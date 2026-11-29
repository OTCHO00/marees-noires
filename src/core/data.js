// Données de jeu : cultes, unités, navires, ressources et savoirs.
// Tout l'équilibrage se règle ici.

// Chaque culte se reconnaît à la couleur de sa lumière.
export const FACTIONS = [
  { id: 0, name: 'Ordre de la Lanterne', short: 'Lanterne', color: '#E8A33D', light: '#F5C26B', sigil: 'lantern' },
  { id: 1, name: 'Enfants du Récif', short: 'Récif', color: '#7FD1B9', light: '#B8EADB', sigil: 'trident' },
  { id: 2, name: 'Veilleurs Pâles', short: 'Veilleurs', color: '#A99BEF', light: '#CEC6F7', sigil: 'eye' },
];

// Le Kraken n'est pas un culte : ses tentacules appartiennent à ce
// pseudo-culte, qui ne joue jamais de tour.
export const KRAKEN = { id: -1, name: 'Le Kraken', short: 'Kraken', color: '#6f9f98', light: '#9fc3c9', sigil: 'eye' };

export const UNITS = {
  acolyte: {
    name: 'Acolyte', hp: 10, atk: 2, def: 2, move: 1, range: 1, cost: 2, tech: null,
    desc: "Il porte la flamme de son culte là où la brume a tout pris.",
  },
  guetteur: {
    name: 'Guetteur', hp: 10, atk: 1, def: 1, move: 2, range: 1, cost: 3, tech: 'guet',
    desc: 'Rapide, longue-vue et lanterne au bout d’une perche. Idéal pour percer la brume.',
  },
  harponneur: {
    name: 'Harponneur', hp: 10, atk: 2, def: 1, move: 1, range: 2, cost: 3, tech: 'harpons',
    desc: 'Lance son harpon à deux cases.',
  },
  gardien: {
    name: 'Gardien', hp: 15, atk: 3, def: 3, move: 1, range: 1, cost: 5, tech: 'rites',
    desc: 'Une chose venue des profondeurs, liée au culte par un pacte.',
  },
  mortier: {
    name: 'Mortier rituel', hp: 10, atk: 4, def: 0, move: 1, range: 3, cost: 8, tech: 'mortiers',
    desc: 'Un mortier de fer gravé de runes. Dévastateur mais fragile.',
  },
};

// Les créatures du Kraken : elles ne se recrutent pas.
export const MONSTERS = {
  tentacule: { name: 'Tentacule', hp: 12, atk: 3, def: 2, move: 0, range: 1, desc: 'Un bras du Kraken, resté à la surface. Il frappe tout ce qui passe à sa portée, puis replonge.' },
};

// Une unité terrestre qui embarque au port devient une barque : elle garde ses
// PV mais prend les caractéristiques du bateau. Au port, la barque s'améliore
// deux fois : navire noir, puis nef abyssale (`next`).
export const VESSELS = {
  barque: { name: 'Barque', atk: 1, def: 1, move: 2, range: 2, deep: false, next: 'navire' },
  navire: { name: 'Navire noir', atk: 3, def: 3, move: 3, range: 2, deep: true, cost: 6, tech: 'navires', next: 'nef' },
  nef: { name: 'Nef abyssale', atk: 5, def: 4, move: 3, range: 3, deep: true, cost: 10, tech: 'nefs' },
};

// Ce qui se récolte. Une troupe qui commence son tour sur la case (un bateau
// pour ce qui est dans l'eau) y passe son action ; les points vont au phare
// qui possède la case. Fermes et mines repoussent (`regrow` tours), le reste
// disparaît une fois pris.
export const RESOURCES = {
  basalte: { name: 'Affleurement de basalte', tech: null, pop: 1, desc: 'Des orgues de pierre noire, faciles à débiter.' },
  ferme: { name: 'Jardin de goémon', tech: 'cultures', pop: 1, regrow: 3, desc: 'Des rangs d’algues qui repoussent sous la brume.' },
  mine: { name: 'Mine de jais', tech: 'cordees', pop: 2, regrow: 4, desc: 'Une veine de pierre noire au flanc de la falaise.' },
  epave: { name: 'Épave échouée', tech: 'pillage', pop: 1, desc: 'Une coque éventrée, encore pleine de cordages et de sel.' },
  relique: { name: 'Relique', tech: 'archeologie', pop: 3, desc: 'Une idole que personne n’a sculptée.' },
  nacre: { name: 'Lit de nacre', tech: 'peche', pop: 1, water: true, desc: 'Des huîtres pâles dans les hauts-fonds.' },
  banc: { name: 'Banc aveugle', tech: 'peche', pop: 2, water: true, desc: 'Des poissons sans yeux qui tournent sous la surface.' },
};

// Ce que l'on bâtit. Le port se pose sur l'eau de ton territoire, au bord de
// tes terres ; le fanal (petit phare) sur une terre de ton territoire ou à
// sa lisière.
export const BUILDINGS = {
  port: { name: 'Port', cost: 4, tech: 'navigation' },
  fanal: { name: 'Fanal', cost: 5, tech: 'fanaux' },
};

// L'arbre compte 5 branches de 4 rangs ; chaque savoir exige le précédent
// de sa branche. `branch` sert à l'affichage en constellations.
// Les couleurs des branches ne reprennent ni celles des cultes ni l'ambre de
// l'action : bleu acier, sable, brique, ivoire, lichen.
export const BRANCHES = [
  { name: 'La Mer', color: '#6f9fb8' },
  { name: 'Les Récoltes', color: '#c9b98a' },
  { name: 'La Guerre', color: '#a8664a' },
  { name: 'La Lumière', color: '#e2d3a3' },
  { name: 'La Foi', color: '#93a77f' },
];

export const TECHS = {
  navigation: { name: 'Navigation', tier: 1, req: null, branch: 0, desc: 'Construire des ports et prendre la mer en barque depuis un port.' },
  peche: { name: 'Pêche aveugle', tier: 2, req: 'navigation', branch: 0, desc: 'Pêcher les bancs aveugles et récolter la nacre, depuis un bateau.', lore: 'Ils n’ont pas d’yeux. Ils n’en ont jamais eu besoin.' },
  navires: { name: 'Navires noirs', tier: 3, req: 'peche', branch: 0, desc: 'Au port, ta barque devient un navire noir, qui brave les abysses.' },
  nefs: { name: 'Nefs abyssales', tier: 4, req: 'navires', branch: 0, desc: 'Au port, ton navire noir devient une nef abyssale : portée 3.', lore: 'Là où la sonde ne touche plus le fond, quelque chose nous écoute.' },
  cultures: { name: 'Cultures', tier: 1, req: null, branch: 1, desc: 'Récolter les jardins de goémon, qui repoussent.' },
  cordees: { name: 'Cordées', tier: 2, req: 'cultures', branch: 1, desc: 'Escalader les falaises et y creuser des mines de jais.' },
  pillage: { name: 'Pillage', tier: 3, req: 'cordees', branch: 1, desc: 'Fouiller les épaves échouées.' },
  archeologie: { name: 'Archéologie interdite', tier: 4, req: 'pillage', branch: 1, desc: 'Exhumer les reliques des falaises.', lore: 'Certaines pierres n’ont pas été taillées par des mains humaines.' },
  harpons: { name: 'Harpons', tier: 1, req: null, branch: 2, desc: 'Débloque le Harponneur.' },
  rites: { name: 'Rites des profondeurs', tier: 2, req: 'harpons', branch: 2, desc: 'Débloque le Gardien, la masse aux mille yeux.', lore: 'Nous l’avons nourri, il nous protège. Pour l’instant.' },
  mortiers: { name: 'Gueules des abysses', tier: 3, req: 'rites', branch: 2, desc: 'Débloque la Gueule-canon.' },
  chant: { name: 'Chant de la Masse', tier: 4, req: 'mortiers', branch: 2, desc: '+1 attaque aux unités qui combattent à côté d’un Gardien.' },
  guet: { name: 'Guet', tier: 1, req: null, branch: 3, desc: 'Débloque le Guetteur sur échasses.', lore: 'Plus haut que la brume, plus loin que la peur.' },
  fanaux: { name: 'Fanaux', tier: 2, req: 'guet', branch: 3, desc: 'Élever des fanaux, de petits phares qui étendent ton territoire et accueillent un fidèle. Tes phares voient à 3 cases.' },
  sourdes: { name: 'Lanternes sourdes', tier: 3, req: 'fanaux', branch: 3, desc: 'Tes unités sont invisibles à l’ennemi, sauf au contact.' },
  oeil: { name: 'Œil de la marée', tier: 4, req: 'sourdes', branch: 3, desc: 'Révèle toute la carte.' },
  liturgie: { name: 'Liturgie', tier: 1, req: null, branch: 4, desc: '+1 huile par tour pour chaque capitale.' },
  processions: { name: 'Processions', tier: 2, req: 'liturgie', branch: 4, desc: 'Veiller soigne 2 PV de plus.', lore: 'Ils marchent en chantant vers la mer, et la mer les guérit.' },
  sacrifice: { name: 'Sacrifice', tier: 3, req: 'processions', branch: 4, desc: 'Sacrifier un fidèle qui n’a pas agi rapporte 5 huile.' },
  eveil: { name: 'Éveil du Dormeur', tier: 4, req: 'sacrifice', branch: 4, cost: 20, desc: 'Victoire immédiate : réveiller ce qui dort sous l’archipel.' },
};

export const CITY_NAMES = [
  'Ker-Ys', 'Phare-Noir', 'Morne-Écume', 'Kerdhu', 'Anse-aux-Noyés', 'Port-Brume',
  'Ys-la-Basse', 'Roc-Hurlant', 'Cloche-Morte', 'Val-Sombre', 'Grève-des-Fanaux', 'Lanternoire',
  'Récif-aux-Veilles', 'Pointe-Silence', 'Havre-Sans-Lune', 'Cap-des-Murmures', 'Écueil-des-Ombres',
  'Baie-des-Absents', 'Fosse-aux-Congres', 'Port-Livide', 'Îlot-des-Cendres', 'Brume-sur-Mer',
  'Goémon-le-Vieux', 'Haute-Marée', 'Brisant-Noir', 'Fanal-Perdu', 'Les Ossuaires', 'Ker-Abîme',
];

export const RULES = {
  startStars: 5,
  maxTurns: 30,
  combatScale: 4.5,
  defenseBonus: 1.5, // mangrove, falaise
  cityDefenseBonus: 1.5,
  healOwn: 4,
  healAway: 2,
  levelTwoBonus: 4, // huile offerte quand une cité passe niveau 2
  meetBonus: 1, // point offert à chacun de tes phares quand tu croises un autre culte
  fanalSpacing: 2, // distance minimale entre un fanal et une autre cité
  // Le Kraken : des remous annoncent où il surgira, un tour à l'avance.
  kraken: {
    first: 5, // tour de la première attaque
    every: 4, // tours entre deux attaques
    damage: 5, // dégâts à tout ce qui se trouve dans la zone
    cityLoss: 2, // points de lumière arrachés aux phares de la zone
    tentacles: 2, // tentacules qui restent à la surface
    life: 2, // tours avant qu'ils ne replongent
    reward: 3, // huile et points pour qui abat un tentacule
  },
};
