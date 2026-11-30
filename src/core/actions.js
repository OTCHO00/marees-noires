// Les actions du jeu sous forme de messages : tout ce qu'un joueur ou l'IA
// peut faire tient dans un petit objet { kind, ... } qui se sérialise en
// JSON. Le serveur les vérifie et les diffuse ; chaque navigateur les
// rejoue sur sa copie de la partie ; un rejeu n'est que leur liste.
// La partie est déterministe : même graine + mêmes actions = même partie.

const unitOf = (game, id) => game.units.find((u) => u.id === id) ?? null;
const cityOf = (game, id) => game.city(id);

const HANDLERS = {
  move: (g, a) => g.moveUnit(unitOf(g, a.unit), a.x, a.y),
  attack: (g, a) => g.attack(unitOf(g, a.unit), unitOf(g, a.target)),
  capture: (g, a) => g.capture(unitOf(g, a.unit)),
  heal: (g, a) => g.heal(unitOf(g, a.unit)),
  sacrifice: (g, a) => g.sacrifice(unitOf(g, a.unit)),
  harvest: (g, a) => g.harvest(unitOf(g, a.unit)),
  fanal: (g, a) => g.buildFanal(unitOf(g, a.unit)),
  upgrade: (g, a) => g.upgradeShip(unitOf(g, a.unit)),
  port: (g, a) => g.buildPort(a.x, a.y),
  train: (g, a) => g.train(cityOf(g, a.city), a.type),
  research: (g, a) => g.research(a.tech),
  reward: (g, a) => g.chooseReward(cityOf(g, a.city), a.choice),
  promote: (g, a) => g.promote(unitOf(g, a.unit)),
  explore: (g, a) => g.explore(unitOf(g, a.unit)),
  build: (g, a) => g.build(a.x, a.y, a.type),
  road: (g, a) => g.buildRoad(a.x, a.y),
  propose: (g, a) => g.proposePeace(a.to),
  accept: (g, a) => g.acceptPeace(a.from),
  decline: (g, a) => g.declinePeace(a.from),
  war: (g, a) => g.declareWar(a.to),
  embassy: (g, a) => g.buildEmbassy(a.city),
  end: (g) => {
    g.endTurn();
    return true;
  },
};

// Les autres modules (règles ajoutées plus tard) enregistrent leurs actions ici.
export function defineAction(kind, handler) {
  HANDLERS[kind] = handler;
}

export const ACTION_KINDS = () => Object.keys(HANDLERS);

// Applique une action si elle est valide pour le joueur qui a la main.
// Renvoie vrai si la partie a changé.
export function applyAction(game, action) {
  const handler = HANDLERS[action?.kind];
  if (!handler || game.result) return false;
  try {
    return Boolean(handler(game, action));
  } catch {
    // Une action mal formée (unité disparue, champ manquant) est simplement refusée.
    return false;
  }
}
