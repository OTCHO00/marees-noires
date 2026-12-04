// Point d'entrée : écran titre, création de la partie, entrées souris/tactile
// et enchaînement des tours (joueur puis IA).
// Les feuilles de style sont liées dans index.html (avant ce script).
import { Game } from './core/game.js';
import { MAP_TYPES } from './core/map.js';
import { aiTurn } from './core/ai.js';
import { applyAction } from './core/actions.js';
import { FACTIONS, UNITS } from './core/data.js';
import { sigil } from './ui/sigil.js';
import { mountGame, mapTitle, showEnd } from './session.js';
import { initOnline } from './net/online.js';
import { createMenuScene } from './three/menuScene.js';
import { buildArena, ARENA_HINT, HARPOON_HINT } from './arena.js';

const $ = (sel) => document.querySelector(sel);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SIZES = [
  { label: 'Petit', size: 16 },
  { label: 'Moyen', size: 20 },
  { label: 'Grand', size: 24 },
];

const setup = { faction: 0, rivals: 2, size: 20 };

const MOTTOS = [
  '«\u00a0Tant qu’une flamme brûle, la mer n’a pas gagné.\u00a0»',
  '«\u00a0Nous sommes nés de l’eau, nous y retournerons.\u00a0»',
  '«\u00a0Nous avons vu ce qui vient. Nous attendons.\u00a0»',
];

// ---------- Écran titre ----------

function picker(el, items, isActive, onPick) {
  const render = () => {
    el.innerHTML = '';
    items.forEach((item) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.innerHTML = item.html;
      if (item.color) b.style.setProperty('--pick', item.color);
      b.classList.toggle('on', isActive(item));
      b.setAttribute('aria-pressed', isActive(item));
      b.onclick = () => {
        onPick(item);
        render();
      };
      el.appendChild(b);
    });
  };
  render();
}

picker(
  $('#factionPicker'),
  FACTIONS.map((f) => ({
    id: f.id, color: f.color,
    html: `${sigil(f, 40, { line: true })}<span class="nm">${f.name}</span><span class="mt">${MOTTOS[f.id]}</span>`
      + `<span class="tr">${f.traitText} Unité : ${UNITS[f.unique].name}.</span>`,
  })),
  (i) => i.id === setup.faction,
  (i) => (setup.faction = i.id),
);
picker(
  $('#rivalPicker'),
  [1, 2].map((n) => ({ n, html: String(n) })),
  (i) => i.n === setup.rivals,
  (i) => (setup.rivals = i.n),
);
picker(
  $('#sizePicker'),
  SIZES.map((s) => ({ ...s, html: s.label })),
  (i) => i.size === setup.size,
  (i) => (setup.size = i.size),
);

// Le menu : une scène 3D vivante, puis le choix de l'expédition.
// Mer « abysse » dans le menu, « aplats » en partie. La page d'essai
// (eau.html) peut imposer un autre style : ?eau=huile, etc.
const params = new URLSearchParams(location.search);
const WATER = params.get('eau') ?? undefined;
// Arène de test des attaques (?arene) : la partie démarre aussitôt.
const ARENA = params.has('arene');
const ARENA_VARIANT = params.get('arene') ?? '';
// Type de carte imposé (?carte=atolls) ; sinon tiré au hasard à chaque partie.
const MAP_TYPE = params.get('carte') ?? undefined;
const pickMap = () => {
  if (MAP_TYPES[MAP_TYPE]) return MAP_TYPE;
  if (ARENA) return 'archipel';
  const ids = Object.keys(MAP_TYPES);
  return ids[Math.floor(Math.random() * ids.length)];
};
const menu = createMenuScene($('#menuScene'), { water: WATER ?? 'abysse' });
// Trois vues dans la même colonne ; la navigation latérale suit la vue
// active, et son point glisse vers l'entrée survolée.
const VIEWS = {
  home: '#menuMain', setup: '#menuSetup', rules: '#menuRulesPanel',
  online: '#menuOnline', ranking: '#menuRanking', replays: '#menuReplays',
};
const navFor = { home: 'home', setup: null, rules: 'rules', online: 'online', ranking: 'ranking', replays: 'replays' };
const dot = $('.mn-dot');
const moveDot = (btn) => {
  if (btn) dot.style.transform = `translateY(${btn.offsetTop + btn.offsetHeight / 2 - 3}px)`;
};
const navOn = () => $('.mn-nav button.on');
function showMenu(view, nav = navFor[view]) {
  Object.entries(VIEWS).forEach(([v, sel]) => $(sel).classList.toggle('hidden', v !== view));
  $('#startScreen').dataset.view = view;
  document.querySelectorAll('.mn-nav button').forEach((b) => b.classList.toggle('on', b.dataset.go === nav));
  moveDot(navOn());
}
function openSetup(sandbox) {
  $('#sandbox').checked = sandbox;
  $('#reveal').checked = false;
  showMenu('setup', sandbox ? 'sandbox' : 'new');
}
$('#menuNew').onclick = () => openSetup(false);
$('#menuSandbox').onclick = () => openSetup(true);
document.querySelectorAll('.mn-nav button').forEach((b) => {
  b.onclick = () => ({
    home: () => showMenu('home'), new: () => openSetup(false), sandbox: () => openSetup(true), rules: () => showMenu('rules'),
    online: () => online.open('online'), ranking: () => online.open('ranking'), replays: () => online.open('replays'),
  })[b.dataset.go]();
  b.onmouseenter = () => moveDot(b);
  b.onfocus = () => moveDot(b);
});
$('.mn-nav').onmouseleave = () => moveDot(navOn());
$('[data-rules]').onclick = () => showMenu('rules');
document.querySelectorAll('[data-back]').forEach((b) => {
  b.onclick = () => showMenu('home');
});
document.fonts.ready.then(() => moveDot(navOn()));
const menuKeys = (e) => {
  if (e.target.closest?.('button, input, select') && e.key === 'Enter') return; // le contrôle focalisé agit seul
  if (['online', 'ranking', 'replays'].includes($('#startScreen').dataset.view) && e.key === 'Enter') return;
  if (e.key === 'Enter') {
    if (!$('#menuSetup').classList.contains('hidden')) $('#startBtn').click();
    else openSetup(false);
  } else if (e.key === 'Escape') {
    showMenu('home');
  }
};
window.addEventListener('keydown', menuKeys);

// Quitte le menu pour une partie (solo, en ligne, spectateur ou rejeu).
function leaveMenu() {
  window.removeEventListener('keydown', menuKeys);
  menu.dispose();
  $('#startScreen').classList.add('hidden');
}
$('#startBtn').onclick = () => {
  leaveMenu();
  startGame();
};
const online = initOnline({ showMenu, leaveMenu, water: WATER });
$('#menuOnlineBtn').onclick = () => online.open('online');
$('#restartBtn').onclick = () => {
  location.href = location.pathname;
};
if (ARENA) {
  setup.size = 24;
  $('#sandbox').checked = true;
  $('#startBtn').click();
}

// ---------- Partie ----------

function startGame() {
  const others = FACTIONS.filter((f) => f.id !== setup.faction).slice(0, setup.rivals);
  const players = [{ faction: setup.faction, human: true }, ...others.map((f) => ({ faction: f.id }))];
  const game = new Game({ size: setup.size, players, sandbox: $('#sandbox').checked, reveal: $('#reveal').checked, mapType: pickMap() });
  const me = setup.faction;
  const focus = ARENA ? buildArena(game, me, ARENA_VARIANT) : null;
  const { renderer, hud } = mountGame(game, { me, water: WATER, focus });
  hud.toast(focus ? (ARENA_VARIANT === 'harpon' ? HARPOON_HINT : ARENA_HINT) : mapTitle(game));

  game.on((e) => {
    if (e.type === 'gameover') setTimeout(() => showEnd(game, me), 900);
  });

  hud.onEndTurn = async () => {
    if (!hud.myTurn) return;
    applyAction(game, { kind: 'end' });
    await runAI(game, renderer, hud);
  };
}

async function runAI(game, renderer, hud) {
  hud.lock(true);
  while (!game.result && !game.current.human) {
    const f = game.current;
    hud.banner(f);
    for (const step of aiTurn(game)) {
      const pos = step.unit ?? step.city ?? (step.x != null ? step : null);
      if (pos && renderer.visible(pos.x, pos.y)) {
        await sleep(260);
        while (renderer.busy()) await sleep(30);
      }
    }
    await sleep(150);
    applyAction(game, { kind: 'end' });
  }
  hud.banner(null);
  hud.lock(false);
  if (!game.result) hud.toast(`Tour ${game.turn} : les feux se rallument.`);
}

