// Génération procédurale d'un archipel : îles, hauts-fonds, mangroves,
// falaises, ressources, capitales des cultes et sanctuaires neutres.
import { createRng } from './rng.js';

const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);

function valueNoise(size, cell, rng) {
  const g = Math.ceil(size / cell) + 2;
  const grid = Array.from({ length: g * g }, () => rng.next());
  const v = (i, j) => grid[j * g + i];
  return (x, y) => {
    const fx = x / cell;
    const fy = y / cell;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = smooth(fx - x0);
    const ty = smooth(fy - y0);
    const a = lerp(v(x0, y0), v(x0 + 1, y0), tx);
    const b = lerp(v(x0, y0 + 1), v(x0 + 1, y0 + 1), tx);
    return lerp(a, b, ty);
  };
}

export const chebyshev = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

// Cinq visages de l'archipel. Chaque type donne une part de terre et une
// fonction de relief (plus c'est haut, plus c'est de la terre) ; `features`
// règle la part de mangroves et de falaises.
export const MAP_TYPES = {
  archipel: {
    name: 'L’Archipel', desc: 'Des îles moyennes séparées par des bras de mer.',
    land: 0.44, features: [0.24, 0.12],
    relief: ({ big, small, edge }) => 0.65 * big + 0.35 * small - Math.max(0, 2 - edge) * 0.18,
  },
  continent: {
    name: 'La Terre des Anciens', desc: 'Un seul grand continent, des lacs noirs et quelques îlots.',
    land: 0.58, features: [0.2, 0.16],
    relief: ({ big, small, radial }) => 1.25 * (1 - radial) + 0.45 * big + 0.2 * small,
  },
  atolls: {
    name: 'Les Atolls', desc: 'Des anneaux de terre autour de lagons peu profonds.',
    land: 0.3, features: [0.3, 0.06],
    relief: ({ small, rings, edge }) => rings + 0.15 * small - Math.max(0, 2 - edge) * 0.3,
  },
  recifs: {
    name: 'Les Mille Récifs', desc: 'Une poussière d’îlots : sans bateau, on ne va nulle part.',
    land: 0.25, features: [0.18, 0.1],
    relief: ({ tiny, small, edge }) => 0.85 * tiny + 0.15 * small - Math.max(0, 2 - edge) * 0.25,
  },
  cratere: {
    name: 'Le Cratère', desc: 'Une couronne de terre autour d’une mer intérieure sans fond, où dort le Kraken.',
    land: 0.42, features: [0.16, 0.24],
    // Le cœur de la mer intérieure, où rêve le Dormeur : rayon en cases pour
    // une carte de 20, proportionnel ailleurs. Rien n'y entre.
    heart: 1.7,
    relief: ({ big, small, radial }) => 1 - Math.abs(radial - 0.62) * 3.2 + 0.35 * big + 0.2 * small,
  },
};

export function generateMap({ size = 16, factions = 2, seed = Date.now(), type = 'archipel' } = {}) {
  const kind = MAP_TYPES[type] ?? MAP_TYPES.archipel;
  const rng = createRng(seed);
  const tiles = [];
  const at = (x, y) => tiles[y * size + x];
  const inBounds = (x, y) => x >= 0 && y >= 0 && x < size && y < size;
  const around = (x, y, r = 1) => {
    const out = [];
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if ((dx || dy) && inBounds(x + dx, y + dy)) out.push(at(x + dx, y + dy));
      }
    }
    return out;
  };

  // 1. Relief : quelques octaves de bruit, que chaque type de carte combine
  // à sa façon (distance au centre, anneaux d'atolls, poussière d'îlots).
  const big = valueNoise(size, 4.5, rng);
  const small = valueNoise(size, 2, rng);
  const tiny = valueNoise(size, 1.4, rng);
  // Centres des atolls, répartis sur la carte.
  const atolls = Array.from({ length: Math.max(4, Math.round(size / 4)) }, () => ({
    x: 3 + rng.next() * (size - 6), y: 3 + rng.next() * (size - 6), r: 2 + rng.next() * 1.4,
  }));
  const c0 = (size - 1) / 2;
  const heights = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const edge = Math.min(x, y, size - 1 - x, size - 1 - y);
      const radial = Math.hypot(x - c0, y - c0) / (size / 2);
      const rings = Math.max(...atolls.map((a) => 1 - Math.abs(Math.hypot(x - a.x, y - a.y) - a.r) * 2.4));
      heights.push(kind.relief({ big: big(x, y), small: small(x, y), tiny: tiny(x, y), edge, radial, rings }));
      tiles.push({ x, y, terrain: 'deep', feature: null, resource: null, city: null, owner: null, region: null });
    }
  }
  const threshold = [...heights].sort((a, b) => b - a)[Math.floor(size * size * kind.land)];
  tiles.forEach((t, i) => {
    if (heights[i] > threshold) t.terrain = 'land';
  });
  // Le cœur interdit, entouré d'un anneau d'eau toujours navigable.
  let heart = null;
  if (kind.heart) {
    heart = { x: c0, y: c0, r: (kind.heart * size) / 20 };
    for (const t of tiles) {
      const d = Math.hypot(t.x - c0, t.y - c0);
      if (d <= heart.r + 1.6) t.terrain = 'deep';
      if (d <= heart.r + 0.35) t.blocked = true;
    }
  }

  // 2. Capitales réparties en cercle autour du centre.
  const capitals = [];
  const angle0 = rng.next() * Math.PI * 2;
  const c = (size - 1) / 2;
  for (let i = 0; i < factions; i++) {
    const ang = angle0 + (i / factions) * Math.PI * 2;
    const tx = c + Math.cos(ang) * size * 0.32;
    const ty = c + Math.sin(ang) * size * 0.32;
    let best = null;
    let bestD = Infinity;
    for (const t of tiles) {
      if (Math.min(t.x, t.y, size - 1 - t.x, size - 1 - t.y) < 2) continue;
      const d = Math.hypot(t.x - tx, t.y - ty) - (t.terrain === 'land' ? 1.5 : 0);
      if (d < bestD && capitals.every((cap) => chebyshev(cap, t) >= 4)) {
        bestD = d;
        best = t;
      }
    }
    capitals.push({ x: best.x, y: best.y });
    // Garantit une petite île de départ.
    best.terrain = 'land';
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) at(best.x + dx, best.y + dy).terrain = 'land';
  }

  // 3. Hauts-fonds autour des côtes, abysses ailleurs.
  for (const t of tiles) {
    if (t.terrain !== 'land') t.terrain = around(t.x, t.y).some((n) => n.terrain === 'land') ? 'shallow' : 'deep';
  }

  // 4. Mangroves et falaises.
  const [mangroves, cliffs] = kind.features;
  for (const t of tiles) {
    if (t.terrain !== 'land') continue;
    const r = rng.next();
    if (r < mangroves) t.feature = 'mangrove';
    else if (r < mangroves + cliffs) t.feature = 'falaise';
  }
  // La capitale et ses abords restent praticables sans savoir (pas de falaise).
  for (const cap of capitals) {
    at(cap.x, cap.y).feature = null;
    for (const n of around(cap.x, cap.y)) if (n.feature === 'falaise') n.feature = null;
  }

  // 5. Phares éteints (repaires neutres), espacés des autres villes. Chaque
  // capitale en a d'abord deux à trois cases, puis on en sème ailleurs, les
  // plus proches des capitales en premier.
  const villages = [];
  const cities = () => [...capitals, ...villages];
  const wanted = Math.round((size * size) / 18);
  const land = rng.shuffle(tiles.filter((t) => t.terrain === 'land' && !t.blocked
    && Math.min(t.x, t.y, size - 1 - t.x, size - 1 - t.y) >= 1));
  const place = (t) => {
    if (!cities().every((city) => chebyshev(city, t) >= 3)) return false;
    t.feature = null;
    villages.push({ x: t.x, y: t.y });
    return true;
  };
  const edgeOk = (t) => Math.min(t.x, t.y, size - 1 - t.x, size - 1 - t.y) >= 1;
  for (const cap of capitals) {
    let near = 0;
    for (const d of [3, 4]) {
      for (const t of land) {
        if (near >= 2) break;
        if (chebyshev(cap, t) === d && place(t)) near++;
      }
      if (near) break;
    }
    // Pas de terre assez proche (atolls, récifs) : un îlot sort de l'eau
    // pour porter le phare.
    if (!near) {
      const spot = rng.shuffle(tiles.filter((t) => chebyshev(cap, t) === 3 && !t.blocked && edgeOk(t)))
        .find((t) => cities().every((city) => chebyshev(city, t) >= 3)
          && !(heart && Math.hypot(t.x - heart.x, t.y - heart.y) <= heart.r + 1.6));
      if (spot) {
        spot.terrain = 'land';
        for (const n of around(spot.x, spot.y)) if (n.terrain === 'deep' && !n.blocked) n.terrain = 'shallow';
        place(spot);
      }
    }
  }
  const toCapital = (t) => Math.min(...capitals.map((cap) => chebyshev(cap, t)));
  const order = land.map((t) => ({ t, d: toCapital(t) + rng.next() * 4 })).sort((a, b) => a.d - b.d);
  for (const { t } of order) {
    if (villages.length >= wanted) break;
    place(t);
  }

  // 6. Ressources : basalte, jardins de goémon, épaves sur la terre nue ;
  // mines de jais et reliques sur les falaises ; nacre et bancs aveugles en mer.
  const isCity = (t) => cities().some((city) => city.x === t.x && city.y === t.y);
  for (const t of tiles) {
    if (isCity(t) || t.blocked) continue;
    const r = rng.next();
    if (t.terrain === 'land' && t.feature === 'falaise') {
      if (r < 0.4) t.resource = 'mine';
      else if (r < 0.55) t.resource = 'relique';
    } else if (t.terrain === 'land' && !t.feature) {
      if (r < 0.22) t.resource = 'basalte';
      else if (r < 0.4) t.resource = 'ferme';
      else if (r < 0.48) t.resource = 'epave';
    } else if (t.terrain === 'shallow') {
      if (r < 0.16) t.resource = 'nacre';
      else if (r < 0.3) t.resource = 'banc';
    } else if (t.terrain === 'deep' && r < 0.05) {
      t.resource = 'banc';
    }
  }
  // Chaque capitale démarre avec deux basaltes, deux jardins et quelque chose
  // à pêcher ; chaque phare éteint, avec au moins un basalte.
  for (const cap of capitals) {
    const ns = rng.shuffle(around(cap.x, cap.y));
    for (const kind of ['basalte', 'basalte', 'ferme', 'ferme']) {
      if (ns.filter((n) => n.resource === kind).length >= 2) continue;
      const spot = ns.find((n) => n.terrain === 'land' && !n.resource && !isCity(n));
      if (spot) {
        spot.feature = null;
        spot.resource = kind;
      }
    }
    if (!ns.some((n) => n.resource === 'nacre' || n.resource === 'banc')) {
      const water = ns.find((n) => n.terrain === 'shallow' && !n.resource);
      if (water) water.resource = 'banc';
    }
  }
  for (const v of villages) {
    const ns = rng.shuffle(around(v.x, v.y));
    if (ns.some((n) => n.resource === 'basalte')) continue;
    const spot = ns.find((n) => n.terrain === 'land' && !n.resource && !isCity(n) && n.feature !== 'falaise');
    if (spot) {
      spot.feature = null;
      spot.resource = 'basalte';
    }
  }

  // 7. Ruines englouties ou oubliées : loin des capitales, sur la terre nue
  // ou en mer ; on les fouille pour une récompense au hasard.
  for (const t of tiles) {
    if (isCity(t) || t.blocked || t.resource || t.feature) continue;
    if (capitals.some((cap) => chebyshev(cap, t) < 3)) continue;
    if (rng.next() < (t.terrain === 'land' ? 0.035 : 0.012)) t.ruin = true;
  }

  return { size, seed, type, tiles, capitals, villages, heart };
}
