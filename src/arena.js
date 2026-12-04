// Arène de test des attaques (adresse : ?arene). Sur une partie en bac à
// sable, un coin de carte devient sept couloirs de basalte séparés par des
// chenaux : dans chacun, une de tes troupes fait face à un Acolyte ennemi,
// juste à portée. Recharger la page remet l'arène à zéro.
// Variante ?arene=harpon : un harponneur, à portée maximale (2 cases) du
// premier de trois acolytes qui se touchent, pour essayer le harponnage.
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
export const HARPOON_HINT = 'Harponnage : clique sur le harponneur, puis sur l’acolyte à deux cases. Chaque victoire le hale sur sa proie ; frappe ensuite l’ennemi voisin. Recharge la page pour recommencer.';

// Vide un coin de carte de W × H cases (le moins peuplé, jamais une
// capitale), le noie en hauts-fonds et le dévoile. Renvoie son origine.
function clearCorner(game, me, W, H) {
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
  const f = game.faction(me);
  for (let y = y0; y < y0 + H; y++) {
    for (let x = x0; x < x0 + W; x++) {
      Object.assign(game.tile(x, y), {
        terrain: 'shallow', feature: null, resource: null, sink: 0, owner: null, region: null, ruin: false, building: null, road: false,
      });
      f.explored.add(y * game.size + x);
    }
  }
  return { x0, y0 };
}

const place = (game, type, owner, x, y, vessel = null) => game.units.push({
  id: game.nextId++, type, owner, x, y, hp: UNITS[type].hp, vessel, home: null, moved: false, attacked: false,
});

// Renvoie la case où poser la caméra.
export function buildArena(game, me, variant = '') {
  if (variant === 'harpon') return buildHarpoonArena(game, me);
  const rival = game.factions.find((f) => f.id !== me).id;
  // Chenaux partout, puis un couloir de basalte par troupe.
  const { x0, y0 } = clearCorner(game, me, W, H);
  LANES.forEach(([type, vessel, dist], i) => {
    const y = y0 + 1 + i * 2;
    const ax = x0 + 1;
    for (let x = ax + (vessel ? 1 : 0); x <= x0 + W - 1; x++) game.tile(x, y).terrain = 'land';
    place(game, type, me, ax, y, vessel);
    place(game, 'acolyte', rival, ax + dist, y);
  });
  return { x: x0 + W / 2, y: y0 + H / 2 };
}

// Une île de 7 × 3 cases : le harponneur à gauche, une case vide, puis trois
// acolytes en zigzag, chacun voisin du suivant.
//   H . A . A
//   . . . A .
function buildHarpoonArena(game, me) {
  const rival = game.factions.find((f) => f.id !== me).id;
  const w = 9;
  const h = 5;
  const { x0, y0 } = clearCorner(game, me, w, h);
  for (let y = y0 + 1; y < y0 + h - 1; y++) {
    for (let x = x0 + 1; x < x0 + w - 1; x++) game.tile(x, y).terrain = 'land';
  }
  const y = y0 + 1;
  const hx = x0 + 1;
  place(game, 'harponneur', me, hx, y);
  place(game, 'acolyte', rival, hx + 2, y); // à portée maximale
  place(game, 'acolyte', rival, hx + 3, y + 1); // voisin du premier
  place(game, 'acolyte', rival, hx + 4, y); // voisin du deuxième
  return { x: hx + 2, y: y + 1 };
}
