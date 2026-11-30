// Une partie à l'écran : rendu 3D, interface, souris/clavier et écran de
// fin. Le solo, le jeu en ligne, le spectateur et le rejeu s'en servent tous.
import { Renderer3D } from './three/renderer3d.js';
import { Hud } from './ui/hud.js';
import { sigil } from './ui/sigil.js';
import { MAP_TYPES } from './core/map.js';
import { THEMES } from './three/themes.js';

const $ = (sel) => document.querySelector(sel);

// Monte la partie : `me` est le culte joué ; un spectateur voit toute la carte.
export function mountGame(game, { me, spectator = false, water, focus = null } = {}) {
  const renderer = new Renderer3D($('#board'), game, spectator ? null : me, { water });
  const hud = new Hud(game, renderer, me, { spectator });
  window.marees = { game, renderer, hud }; // pratique pour déboguer dans la console
  const home = spectator ? null : game.citiesOf(me)[0];
  const c = (game.size - 1) / 2;
  renderer.centerOn(focus?.x ?? home?.x ?? c, focus?.y ?? home?.y ?? c, true);
  renderer.setZoom(focus ? 6 : spectator ? 7 : window.innerWidth < 720 ? 4.2 : 3.6);
  bindInput(renderer, hud);
  return { renderer, hud };
}

// Barre de vue des spectateurs : suivre la brume d'un culte, ou voir toute
// la carte. `names` : pseudos des joueurs humains, par culte.
export function mountViewSwitcher(game, renderer, hud, { names = {}, initial = null } = {}) {
  const bar = $('#viewBar');
  const choices = [{ id: null, label: 'Toute la carte' }, ...game.factions.map((f) => ({
    id: f.id, label: names[f.id] ? `${f.short} · ${names[f.id]}` : f.short, color: f.color,
  }))];
  const set = (id) => {
    hud.viewer = id;
    renderer.setViewer(id);
    hud.refresh();
    bar.querySelectorAll('button').forEach((b) => b.classList.toggle('on', String(b.dataset.view) === String(id)));
  };
  bar.innerHTML = `<span class="vb-label">Vue</span>${choices.map((c) => `<button data-view="${c.id}">${c.color ? `<i style="background:${c.color}"></i>` : ''}${c.label}</button>`).join('')}`;
  bar.onclick = (e) => {
    const b = e.target.closest('[data-view]');
    if (b) set(b.dataset.view === 'null' ? null : Number(b.dataset.view));
  };
  bar.classList.remove('hidden');
  set(initial);
}

// Le nom de la carte et de son thème, annoncé au début de la partie.
export function mapTitle(game) {
  const theme = THEMES[game.mapType];
  return `${MAP_TYPES[game.mapType].name} — ${theme.name}. ${theme.sub}.`;
}

// Écran de fin. `extra` (en ligne) : classement Elo et lien vers le rejeu.
export function showEnd(game, me, extra = {}) {
  const r = game.result;
  const won = r.winner === me;
  $('#endTitle').textContent = won ? 'Ta flamme demeure' : 'Ta flamme s’éteint';
  const winner = r.winner != null ? game.faction(r.winner) : null;
  $('#endReason').textContent = r.reason === 'conquest'
    ? (won ? 'Tous les autres feux se sont éteints. L’archipel n’obéit plus qu’à toi.' : `${winner.name} règnent seuls sur l’archipel.`)
    : r.reason === 'awakening'
      ? (won ? 'Ce qui dormait sous l’archipel s’est éveillé à ton appel. Plus rien ne peut s’opposer à ton culte.' : `${winner.name} ont réveillé le Dormeur. L’archipel leur appartient.`)
      : r.reason === 'score'
      ? (won ? 'Après trente marées, ton culte brille plus fort que tous les autres.' : `Après trente marées, ${winner.name} l’emportent.`)
      : 'Ta dernière cité est tombée. La brume a tout recouvert.';
  $('#scoreTable').innerHTML = [...game.factions]
    .sort((a, b) => game.score(b.id) - game.score(a.id))
    .map((f) => {
      const player = extra.names?.[f.id];
      const elo = extra.elo?.[f.id];
      const eloText = elo ? ` <small class="elo ${elo.after >= elo.before ? 'up' : 'down'}">${elo.before} → ${elo.after}</small>` : '';
      return `<tr><td>${sigil(f, 28, { line: true })}<span>${f.name}${player ? ` · ${player}` : ''}${f.alive ? '' : ' · éteint'}${eloText}</span></td><td>${game.score(f.id)}</td></tr>`;
    })
    .join('');
  if (extra.spectator) $('#endTitle').textContent = r.winner != null ? `${game.faction(r.winner).name} l’emportent` : 'Fin de la partie';
  $('#endActions').innerHTML = extra.actions ?? '';
  $('#endScreen').classList.remove('hidden');
}

// ---------- Souris, tactile et clavier ----------

export function bindInput(renderer, hud) {
  const canvas = $('#board');
  const pointers = new Map();
  let drag = null;
  let pinch = null;

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      drag = { x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, moved: false };
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = Math.hypot(a.x - b.x, a.y - b.y);
      drag = null;
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      renderer.zoomAt(pinch / d, (a.x + b.x) / 2, (a.y + b.y) / 2);
      pinch = d;
      return;
    }
    if (drag) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6) {
        drag.moved = true;
        canvas.classList.add('dragging');
      }
      if (drag.moved) renderer.panBy(e.clientX - drag.lastX, e.clientY - drag.lastY);
      drag.lastX = e.clientX;
      drag.lastY = e.clientY;
      return;
    }
    const t = renderer.pick(e.clientX, e.clientY);
    hud.handleHover(t?.x, t?.y, e.clientX, e.clientY);
  });

  const release = (e) => {
    pointers.delete(e.pointerId);
    canvas.classList.remove('dragging');
    if (pointers.size < 2) pinch = null;
    if (drag && !drag.moved && e.type === 'pointerup') {
      const t = renderer.pick(e.clientX, e.clientY);
      if (t) hud.handleClick(t.x, t.y);
    }
    drag = null;
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('pointerleave', () => hud.handleHover(null, null, 0, 0));

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    renderer.zoomAt(Math.exp(e.deltaY * 0.0015), e.clientX, e.clientY);
  }, { passive: false });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      hud.closeTech();
      hud.select(null);
    } else if (e.key === 'Enter') {
      hud.onEndTurn?.();
    } else if (e.key.toLowerCase() === 't') {
      if ($('#techModal').classList.contains('hidden')) hud.openTech();
      else hud.closeTech();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      hud.cycleUnits();
    }
  });
}
