// Données de jeu : cultes, unités, navires, ressources et savoirs.
// Tout l'équilibrage se règle ici.

// Chaque culte se reconnaît à la couleur de sa lumière, démarre avec son
// savoir (`start`), a un avantage permanent (`trait`) et une unité à lui
// (`unique`, voir UNITS).
export const FACTIONS = [
  {
    id: 0, name: 'Ordre de la Lanterne', short: 'Lanterne', color: '#E8A33D', light: '#F5C26B', sigil: 'lantern',
    start: 'cultures', trait: 'vision', unique: 'porteflamme',
    traitText: 'Ses fidèles voient une case plus loin dans la brume.',
  },
  {
    id: 1, name: 'Enfants du Récif', short: 'Récif', color: '#7FD1B9', light: '#B8EADB', sigil: 'trident',
    start: 'navigation', trait: 'maree', unique: 'plongeur',
    traitText: 'Ses bateaux avancent d’une case de plus.',
  },
  {
    id: 2, name: 'Veilleurs Pâles', short: 'Veilleurs', color: '#A99BEF', light: '#CEC6F7', sigil: 'eye',
    start: 'liturgie', trait: 'veille', unique: 'voile',
    traitText: 'Veiller soigne 2 PV de plus.',
  },
];

// Le Kraken n'est pas un culte : ses tentacules appartiennent à ce
// pseudo-culte, qui ne joue jamais de tour.
export const KRAKEN = { id: -1, name: 'Le Kraken', short: 'Kraken', color: '#6f9f98', light: '#9fc3c9', sigil: 'eye' };

// `damage` : dégâts fixes, quels que soient la défense et les PV (sinon la
// formule de combat s'applique).
export const UNITS = {
  acolyte: {
    // `diagonal` : coût d'un pas en diagonale (2 cases en ligne droite, 1 seule en diagonale).
    name: 'Acolyte', hp: 10, atk: 2, def: 2, move: 2, diagonal: 1.5, range: 1, cost: 2, tech: null, skills: ['retranchement'],
    desc: "Il porte la flamme de son culte là où la brume a tout pris.",
  },
  guetteur: {
    name: 'Guetteur', hp: 10, atk: 1, def: 1, move: 3, range: 1, cost: 3, tech: null, skills: ['repli'],
    desc: 'Rapide, longue-vue et lanterne au bout d’une perche. Idéal pour percer la brume.',
  },
  harponneur: {
    name: 'Harponneur', hp: 10, atk: 2, damage: 10, def: 1, move: 1, range: 2, cost: 3, tech: 'harpons', skills: ['harponnage'],
    desc: 'Lance son harpon à deux cases, puis se hale jusqu’à sa proie.',
  },
  gardien: {
    name: 'Gardien', hp: 15, atk: 3, def: 3, move: 1, range: 1, cost: 5, tech: 'rites', skills: ['retranchement'],
    desc: 'Une chose venue des profondeurs, liée au culte par un pacte.',
  },
  mortier: {
    name: 'Mortier rituel', hp: 10, atk: 4, damage: 11, def: 0, move: 1, range: 3, cost: 8, tech: 'mortiers', skills: ['eclaboussure'],
    desc: 'Un mortier de fer gravé de runes. Dévastateur mais fragile.',
  },
  // Unités propres à un culte (`cult`).
  porteflamme: {
    name: 'Porte-Fanal', hp: 10, atk: 2, def: 2, move: 1, range: 2, cost: 4, tech: null, cult: 0, skills: ['clairvoyance'],
    desc: 'Il porte au bout d’une perche une lanterne qui perce la brume à trois cases.',
  },
  plongeur: {
    name: 'Plongeur', hp: 10, atk: 2, def: 2, move: 2, range: 1, cost: 4, tech: null, cult: 1, skills: ['amphibie'],
    desc: 'Sous son casque de verre, il marche sur les hauts-fonds sans bateau.',
  },
  voile: {
    name: 'Voilé', hp: 8, atk: 3, def: 1, move: 2, range: 1, cost: 4, tech: null, cult: 2, skills: ['invisible', 'repli'],
    desc: 'Personne ne le voit venir : il n’apparaît qu’à ceux qu’il touche.',
  },
  // L'avatar : offert par un phare de niveau 5, jamais recruté.
  avatar: {
    name: 'Avatar du culte', hp: 40, atk: 5, def: 4, move: 1, range: 1, cost: null, tech: null, special: true, skills: ['retranchement', 'acharnement'],
    desc: 'Ce que le culte a appelé des profondeurs pour le protéger. Il ne recule devant rien.',
  },
};

// Compétences des unités : nom et effet, pour l'interface.
export const SKILLS = {
  retranchement: ['Retranchement', 'Profite des défenses du phare où il se tient (et de ses remparts).'],
  repli: ['Repli', 'Peut encore se déplacer après avoir attaqué.'],
  acharnement: ['Acharnement', 'Peut attaquer de nouveau après avoir tué.'],
  harponnage: ['Harponnage', 'S’il tue d’un coup, il prend la place de sa proie et peut frapper un ennemi voisin, tant qu’il en tue.'],
  eclaboussure: ['Éclaboussure', 'Blesse aussi les ennemis voisins de sa cible (moitié des dégâts).'],
  clairvoyance: ['Clairvoyance', 'Voit à trois cases.'],
  amphibie: ['Amphibie', 'Marche sur les hauts-fonds sans prendre de bateau.'],
  invisible: ['Invisible', 'L’ennemi ne le voit qu’au contact.'],
};

// Récompenses offertes quand un phare monte de niveau : on en choisit une
// des deux. Au-delà du niveau 5, on reprend celles du niveau 5.
export const CITY_REWARDS = {
  2: [
    { id: 'atelier', name: 'Atelier', desc: '+1 huile par tour pour ce phare.' },
    { id: 'eclaireur', name: 'Éclaireur des brumes', desc: 'Un éclaireur part au hasard et dévoile la carte sur son passage.' },
  ],
  3: [
    { id: 'rempart', name: 'Remparts', desc: 'Les fidèles retranchés dans ce phare se défendent quatre fois mieux.' },
    { id: 'tresor', name: 'Trésor', desc: '+5 huile tout de suite.' },
  ],
  4: [
    { id: 'rayonnement', name: 'Rayonnement', desc: 'Le territoire du phare s’étend à deux cases.' },
    { id: 'ferveur', name: 'Ferveur', desc: '+3 points de lumière pour ce phare.' },
  ],
  5: [
    { id: 'monument', name: 'Monument', desc: '+100 points de score, pour toujours.' },
    { id: 'avatar', name: 'Avatar du culte', desc: 'Une créature colossale (40 PV) sort du phare.' },
  ],
};

// Récompenses possibles d'une ruine, tirées au hasard.
export const RUIN_REWARDS = ['huile', 'savoir', 'fidele', 'carte', 'lumiere'];

export const VETERAN_KILLS = 3; // victoires pour devenir vétéran (+5 PV max)

// Les créatures du Kraken : elles ne se recrutent pas.
export const MONSTERS = {
  tentacule: {
    name: 'Tentacule', hp: 12, atk: 3, def: 2, move: 1, range: 1,
    desc: 'Un bras du Kraken, resté à la surface et tourné vers la côte. Il fouette les trois cases devant lui, glisse vers la proie la plus proche, puis replonge au bout de trois tours.',
  },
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
  ferme: { name: 'Jardin de goémon', tech: 'cultures', pop: 1, regrow: 2, desc: 'Des rangs d’algues qui repoussent sous la brume.' },
  mine: { name: 'Mine de jais', tech: 'cordees', pop: 2, regrow: 3, desc: 'Une veine de pierre noire au flanc de la falaise.' },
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
  // Bâtiments qui se combinent : ils rapportent des points de lumière selon
  // les ressources voisines (`near`, `per` point chacune).
  fumoir: {
    name: 'Fumoir', cost: 5, tech: 'peche', near: ['banc', 'nacre', 'ferme'], per: 1,
    desc: 'On y fume la pêche et le goémon : +1 point de lumière par banc, lit de nacre ou jardin voisin.',
  },
  fonderie: {
    name: 'Fonderie de jais', cost: 6, tech: 'cordees', near: ['mine'], per: 2,
    desc: 'On y fond le jais des mines : +2 points de lumière par mine voisine.',
  },
  fanal: { name: 'Fanal', cost: 5, tech: 'fanaux' },
  route: { name: 'Route', cost: 2, tech: 'cultures', desc: 'Dans ton territoire, on y avance deux fois plus vite.' },
  ambassade: { name: 'Ambassade', cost: 5, tech: 'diplomatie' },
};

// L'arbre compte 5 branches ; chaque savoir exige le précédent de sa
// branche. `branch` donne la colonne de l'arbre.
// Les couleurs des branches ne reprennent ni celles des cultes ni l'ambre de
// l'action : bleu acier, sable, brique, ivoire, lichen.
export const BRANCHES = [
  { name: 'La Mer', color: '#6f9fb8' },
  { name: 'Les Récoltes', color: '#c9b98a' },
  { name: 'La Guerre', color: '#a8664a' },
  { name: 'L’Abondance', color: '#e2d3a3' },
  { name: 'La Foi', color: '#93a77f' },
];

export const TECHS = {
  navigation: { name: 'Navigation', tier: 1, req: null, branch: 0, desc: 'Construire des ports et prendre la mer en barque depuis un port.' },
  peche: { name: 'Pêche aveugle', tier: 2, req: 'navigation', branch: 0, desc: 'Pêcher les bancs aveugles et la nacre depuis un bateau, et bâtir des fumoirs.', lore: 'Ils n’ont pas d’yeux. Ils n’en ont jamais eu besoin.' },
  navires: { name: 'Navires noirs', tier: 3, req: 'peche', branch: 0, desc: 'Au port, ta barque devient un navire noir, qui brave les abysses.' },
  nefs: { name: 'Nefs abyssales', tier: 4, req: 'navires', branch: 0, desc: 'Au port, ton navire noir devient une nef abyssale : portée 3.', lore: 'Là où la sonde ne touche plus le fond, quelque chose nous écoute.' },
  cultures: { name: 'Cultures', tier: 1, req: null, branch: 1, desc: 'Récolter les jardins de goémon, qui repoussent, et tracer des routes.' },
  cordees: { name: 'Cordées', tier: 2, req: 'cultures', branch: 1, desc: 'Escalader les falaises, y creuser des mines de jais et bâtir des fonderies.' },
  pillage: { name: 'Pillage', tier: 3, req: 'cordees', branch: 1, desc: 'Fouiller les épaves échouées.' },
  archeologie: { name: 'Archéologie interdite', tier: 4, req: 'pillage', branch: 1, desc: 'Exhumer les reliques des falaises.', lore: 'Certaines pierres n’ont pas été taillées par des mains humaines.' },
  harpons: { name: 'Harpons', tier: 1, req: null, branch: 2, desc: 'Débloque le Harponneur.' },
  rites: { name: 'Rites des profondeurs', tier: 2, req: 'harpons', branch: 2, desc: 'Débloque le Gardien, la masse aux mille yeux.', lore: 'Nous l’avons nourri, il nous protège. Pour l’instant.' },
  mortiers: { name: 'Gueules des abysses', tier: 3, req: 'rites', branch: 2, desc: 'Débloque la Gueule-canon.' },
  chant: { name: 'Chant de la Masse', tier: 4, req: 'mortiers', branch: 2, desc: '+1 attaque aux unités qui combattent à côté d’un Gardien.' },
  fanaux: { name: 'Fanaux', tier: 1, req: null, branch: 3, desc: 'Élever des fanaux, de petits phares qui étendent ton territoire et accueillent un fidèle.', lore: 'Une flamme de plus, et la brume recule d’un pas.' },
  greniers: { name: 'Greniers', tier: 2, req: 'fanaux', branch: 3, desc: 'Chaque récolte rapporte aussi 1 huile.' },
  processions: { name: 'Processions', tier: 3, req: 'greniers', branch: 3, desc: 'Une troupe peut encore se déplacer après avoir récolté.', lore: 'Ils chantent en portant les paniers, et personne ne se retourne.' },
  grandphare: { name: 'Grand Phare', tier: 4, req: 'processions', branch: 3, desc: 'Tes phares de niveau 5 ou plus produisent 2 huile de plus par tour.' },
  liturgie: { name: 'Liturgie', tier: 1, req: null, branch: 4, desc: '+1 huile par tour pour chaque capitale.' },
  diplomatie: { name: 'Pactes', tier: 2, req: 'liturgie', branch: 4, desc: 'Bâtir des ambassades dans les capitales voisines (+2 huile par tour pour chacun, +4 en paix).', lore: 'Même les cultes rivaux craignent ce qui dort.' },
  sacrifice: { name: 'Sacrifice', tier: 3, req: 'diplomatie', branch: 4, desc: 'Sacrifier un fidèle qui n’a pas agi rapporte 5 huile.' },
};

// Noms des phares : des langues mortes, noyées ou qui n'ont jamais été
// humaines (gallois, breton, irlandais, vieux norrois, allemand, latin, et
// ce qu'on murmure sous la mer).
export const CITY_NAMES = [
  "Y'ha-Lthor", 'Nhal-Ghaa', 'Ulthrâm', 'Kadh-Ys', 'Morvoren', 'Annwfyn', 'Hy-Brasail', 'Mnar-Dûl',
  "Sarq'ath", "Gh'aroth", 'Ib-Neth', 'Carcossa', 'Hali-Thren', 'Vhoorl', "Ngh'thal", 'Ys-Dhuine',
  'Kthel-Mor', 'Draugvik', 'Naglfar', 'Hrafnholt', 'Nebelheim', 'Tiefenhall', 'Lyonesse', 'Vineta',
  'Thalassor', "R'thun", 'Oth-Nagai', 'Xul-Ghorra', 'Yhoth-Maer', 'Kêr-Morgan', 'Tír-fo-Thuinn',
  'Mare Tenebrum', 'Abyssus Vetus', 'Umbra Salis', 'Dhûl-Oran', 'Skerjahaug', 'Myrkvatn', 'Nhaoth',
  'Zhar-Ilun', "Kh'yoth", 'Uln-Varra', 'Gholl-Myr', "Ith-Qaal", 'Szeth-Moor',
];

export const RULES = {
  startStars: 5,
  maxTurns: 30,
  combatScale: 4.5,
  defenseBonus: 1.5, // mangrove, falaise
  cityDefenseBonus: 1.5,
  healOwn: 4,
  healAway: 2,
  wallBonus: 4, // défense des fidèles retranchés derrière des remparts
  embassyIncome: 2, // huile par tour et par ambassade (pour chacun), doublée en paix
  monumentScore: 100,
  fanalSpacing: 2, // distance minimale entre un fanal et une autre cité
  grandPhareLevel: 5, // Grand Phare : niveau à partir duquel un phare rapporte plus
  grandPhareIncome: 2,
  meetBonus: 1, // point offert à chacun de tes phares quand tu croises un autre culte
  // Le Kraken : des remous annoncent où il surgira, un tour à l'avance.
  kraken: {
    first: 5, // tour de la première attaque
    every: 4, // tours entre deux attaques
    damage: 5, // dégâts à tout ce qui se trouve dans la zone
    tentacles: 2, // tentacules qui restent à la surface
    life: 3, // tours avant qu'ils ne replongent
    reward: 3, // huile pour qui abat un tentacule
  },
};
