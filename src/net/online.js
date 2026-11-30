// Tout le jeu en ligne côté navigateur : le lobby (pseudo, salons, partie
// rapide), le classement, la liste des rejeux, puis la partie elle-même —
// jouée, regardée en spectateur ou rejouée pas à pas.
//   ?en-ligne        ouvre directement le lobby
//   ?regarder=ID     regarde la partie en cours du salon ID
//   ?rejeu=ID        rejoue une partie terminée
import { Connection, withProfile } from './client.js';
import { Game } from '../core/game.js';
import { applyAction } from '../core/actions.js';
import { FACTIONS } from '../core/data.js';
import { MAP_TYPES } from '../core/map.js';
import { sigil } from '../ui/sigil.js';
import { mountGame, mapTitle, showEnd } from '../session.js';

const $ = (sel) => document.querySelector(sel);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const faction = (id) => FACTIONS.find((f) => f.id === id);
const mapName = (id) => (id === 'random' ? 'Au hasard' : MAP_TYPES[id]?.name ?? id);
const arrow = '<svg class="mn-arrow" viewBox="0 0 26 12" width="26" height="12" aria-hidden="true"><path d="M0 6h24M19 1l5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.2" /></svg>';

export function initOnline({ showMenu, leaveMenu, water }) {
  const conn = new Connection();
  const state = { rooms: [], room: null, queue: { waiting: false }, inGame: false };
  const params = new URLSearchParams(location.search);

  // ---------- Lobby ----------

  conn.on('status', (s) => {
    $('#olStatus').textContent = { connecting: 'Connexion…', online: 'En ligne', offline: 'Hors ligne — nouvel essai…' }[s] ?? '';
    $('#olStatus').dataset.state = s;
  });
  conn.on('welcome', ({ player }) => {
    if (document.activeElement !== $('#olName')) $('#olName').value = player.name;
    $('#olElo').textContent = `${player.elo} Elo · ${player.games} partie${player.games > 1 ? 's' : ''}`;
  });
  conn.on('error', ({ message }) => flash(message));
  conn.on('rooms', ({ rooms }) => {
    state.rooms = rooms;
    // Mon salon : celui où j'ai une place et qui n'a pas commencé.
    state.room = rooms.find((r) => r.status === 'lobby' && r.seats.some((s) => s.playerId === conn.player?.id)) ?? null;
    renderRooms();
    renderRoom();
  });
  conn.on('room', ({ room }) => {
    state.room = room && room.status === 'lobby' ? room : null;
    renderRoom();
  });
  conn.on('queue', (q) => {
    state.queue = q;
    renderQueue();
  });
  conn.on('leaderboard', ({ rows }) => {
    $('#olRanking').innerHTML = rows.length
      ? rows.map((r, i) => `<tr${r.id === conn.player?.id ? ' class="me"' : ''}><td><span class="rank">${i + 1}</span><span>${esc(r.name)}</span></td><td>${r.elo}<small>${r.wins} / ${r.games}</small></td></tr>`).join('')
      : '<tr><td colspan="2">Personne n’a encore joué de partie classée.</td></tr>';
  });
  conn.on('replays', ({ rows }) => {
    $('#olReplays').innerHTML = rows.length
      ? rows.map((r) => {
        const s = r.summary;
        const winner = s.players.find((p) => p.faction === s.winner);
        const who = s.players.map((p) => `<i style="background:${faction(p.faction).color}"></i>${esc(p.name ?? 'IA')}`).join(' ');
        return `<div class="ol-item"><div><b>${esc(s.room)}</b><span>${mapName(s.mapType)} · ${s.turns} tours · ${winner ? `${esc(winner.name ?? faction(winner.faction).short)} l’emporte` : 'sans vainqueur'}${r.ranked ? ' · classée' : ''}</span><span class="who">${who}</span></div>
          <a class="mn-btn ghost small" href="${withProfile(`?rejeu=${encodeURIComponent(r.id)}`)}">Revoir</a></div>`;
      }).join('')
      : '<p class="mn-intro">Aucune partie terminée pour l’instant.</p>';
  });

  function flash(message) {
    const el = $('#olFlash');
    el.textContent = message;
    el.classList.remove('hidden');
    clearTimeout(flash.t);
    flash.t = setTimeout(() => el.classList.add('hidden'), 4000);
  }

  function renderQueue() {
    const q = state.queue;
    $('#olQuick').innerHTML = q.waiting ? 'Annuler la recherche' : `Partie rapide ${arrow}`;
    $('#olQuick').classList.toggle('primary', !q.waiting);
    $('#olQuick').classList.toggle('ghost', !!q.waiting);
    $('#olQueue').textContent = q.waiting
      ? `Recherche d’un adversaire de ton niveau… (${q.players} en file)`
      : 'Deux joueurs de niveau proche et une IA. Partie classée.';
  }

  function renderRooms() {
    const list = state.rooms.filter((r) => r.id !== state.room?.id);
    $('#olRooms').innerHTML = list.length
      ? list.map((r) => {
        const seats = r.seats.map((s) => `<i style="background:${faction(s.faction).color}"></i>${esc(s.name)}`).join(' ');
        const playing = r.status === 'playing';
        const full = r.seats.length >= r.settings.maxPlayers;
        return `<div class="ol-item"><div><b>${esc(r.name)}</b>
          <span>${playing ? `En jeu · tour ${r.turn}` : r.status === 'ended' ? 'Terminée' : `En attente · ${r.seats.length}/${r.settings.maxPlayers}`} · ${mapName(r.settings.mapType)}${r.spectators ? ` · ${r.spectators} spectateur${r.spectators > 1 ? 's' : ''}` : ''}</span>
          <span class="who">${seats}</span></div>
          ${playing || r.status === 'ended'
            ? `<a class="mn-btn ghost small" href="${withProfile(`?regarder=${encodeURIComponent(r.id)}`)}">Regarder</a>`
            : `<button class="mn-btn ghost small" data-join="${r.id}" ${full ? 'disabled' : ''}>Rejoindre</button>`}</div>`;
      }).join('')
      : '<p class="mn-intro">Aucun salon ouvert. Crée le tien, ou lance une partie rapide.</p>';
  }

  function renderRoom() {
    const r = state.room;
    $('#olRoom').classList.toggle('hidden', !r);
    $('#olLobbyTools').classList.toggle('hidden', !!r);
    if (!r) return;
    const me = conn.player?.id;
    const host = r.hostId === me;
    const mine = r.seats.find((s) => s.playerId === me);
    const free = FACTIONS.filter((f) => !r.seats.some((s) => s.faction === f.id));
    $('#olRoom').innerHTML = `
      <h3 class="mn-label">Ton salon</h3>
      <p class="ol-room-name">${esc(r.name)}</p>
      <p class="mn-intro">${mapName(r.settings.mapType)} · ${r.settings.size} × ${r.settings.size} · ${r.settings.maxPlayers} cultes${r.settings.ai ? ', IA pour les places vides' : ''} · ${r.settings.turnSeconds} s par tour</p>
      <ul class="ol-seats">${r.seats.map((s) => `<li><span class="sw" style="background:${faction(s.faction).color}"></span>
        <span>${esc(s.name)}${s.playerId === r.hostId ? ' <small>hôte</small>' : ''}${s.online ? '' : ' <small>hors ligne</small>'}</span>
        <span class="cult">${faction(s.faction).name}</span></li>`).join('')}
        ${Array.from({ length: r.settings.maxPlayers - r.seats.length }, () => `<li class="empty"><span class="sw"></span><span>${r.settings.ai ? 'IA' : 'Place libre'}</span></li>`).join('')}</ul>
      ${mine && free.length ? `<div class="ol-row"><span class="mn-label">Changer de culte</span>${free.map((f) => `<button class="mn-btn ghost small" data-faction="${f.id}">${f.short}</button>`).join('')}</div>` : ''}
      <div class="mn-actions">
        ${host ? `<button class="mn-btn primary" id="olStart">Lancer la partie ${arrow}</button>` : '<p class="mn-intro">L’hôte lancera la partie.</p>'}
        <button class="mn-btn ghost" id="olLeave">Quitter le salon</button>
      </div>`;
    $('#olStart')?.addEventListener('click', () => conn.send({ type: 'room.start', room: r.id }));
    $('#olLeave').addEventListener('click', () => conn.send({ type: 'room.leave' }));
    document.querySelectorAll('[data-faction]').forEach((b) => {
      b.onclick = () => conn.send({ type: 'room.faction', room: r.id, faction: Number(b.dataset.faction) });
    });
  }

  $('#olRooms').addEventListener('click', (e) => {
    const b = e.target.closest('[data-join]');
    if (b) conn.send({ type: 'room.join', room: b.dataset.join });
  });
  $('#olQuick').addEventListener('click', () => conn.send({ type: state.queue.waiting ? 'queue.leave' : 'queue.join' }));
  $('#olName').addEventListener('change', (e) => conn.rename(e.target.value));
  $('#olCreate').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    conn.send({
      type: 'room.create',
      name: f.get('name'),
      settings: {
        mapType: f.get('map'), size: Number(f.get('size')), maxPlayers: Number(f.get('players')),
        ai: f.get('ai') === 'on', turnSeconds: Number(f.get('time')),
      },
    });
  });
  $('#olMapSelect').innerHTML = ['random', ...Object.keys(MAP_TYPES)].map((id) => `<option value="${id}">${mapName(id)}</option>`).join('');

  // ---------- Partie en ligne (jouée ou regardée) ----------

  conn.on('game.start', (msg) => {
    if (state.inGame) {
      // Déjà dans cette partie : une reconnexion. On recharge pour repartir propre.
      if (msg.room === state.inGame) location.reload();
      return;
    }
    state.inGame = msg.room;
    enterGame(msg);
  });

  function enterGame(msg) {
    leaveMenu();
    const game = Game.fromSetup(msg.setup);
    // On rattrape les actions déjà jouées (spectateur arrivé en cours, reconnexion).
    for (const a of msg.actions) applyAction(game, a);
    let applied = msg.actions.length;
    const spectator = msg.you == null;
    const me = spectator ? game.factions[0].id : msg.you;
    const names = Object.fromEntries(msg.setup.players.filter((p) => p.human).map((p) => [p.faction, p.name]));
    const { renderer, hud } = mountGame(game, { me, spectator, water });
    hud.dispatch = (action) => {
      conn.send({ type: 'game.action', room: msg.room, action });
      return true;
    };
    hud.onEndTurn = () => {
      if (hud.myTurn) hud.dispatch({ kind: 'end' });
    };
    hud.toast(spectator ? `Tu regardes ${mapTitle(game)}` : mapTitle(game));
    let clockOffset = msg.now - Date.now();
    let deadline = msg.deadline;
    const timer = $('#turnTimer');
    timer.classList.remove('hidden');
    const showTurn = () => {
      const current = game.current;
      const mine = !spectator && current.id === me;
      hud.lock(!mine);
      const who = names[current.id] ? `${names[current.id]} (${current.short}) joue…` : `${current.name} agissent dans la brume…`;
      hud.banner(mine || game.result ? null : current, who);
    };
    setInterval(() => {
      const left = deadline ? Math.max(0, Math.round((deadline - Date.now() - clockOffset) / 1000)) : null;
      timer.textContent = left == null ? 'L’IA joue' : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
      timer.classList.toggle('urgent', left != null && left <= 10);
    }, 250);
    showTurn();

    conn.on('game.action', (m) => {
      if (m.index < applied) return; // déjà rattrapée
      if (m.index > applied) {
        location.reload(); // un trou dans la suite : on se resynchronise
        return;
      }
      applyAction(game, m.action);
      applied++;
      if (m.action.kind === 'end') showTurn();
      hud.select(hud.sel && (hud.sel.kind !== 'unit' || game.units.includes(hud.sel.unit)) ? hud.sel : null);
    });
    conn.on('game.turn', (m) => {
      deadline = m.deadline;
      clockOffset = m.now - Date.now();
      showTurn();
    });
    conn.on('game.rejected', (m) => hud.toast(m.message, '#e58c7a'));
    conn.on('game.over', (m) => {
      timer.classList.add('hidden');
      setTimeout(() => {
        showEnd(game, me, {
          spectator, names, elo: m.elo,
          actions: `<a class="mn-btn ghost" href="${withProfile(`?rejeu=${encodeURIComponent(m.replay)}`)}">Revoir la partie</a>
            <a class="mn-btn ghost" href="${withProfile('?en-ligne')}">Retour au lobby</a>`,
        });
      }, 1200);
    });
    void renderer;
  }

  // ---------- Rejeu ----------

  conn.on('replay', ({ game: saved }) => enterReplay(saved));

  async function enterReplay(saved) {
    leaveMenu();
    const game = Game.fromSetup(saved.setup);
    const me = game.factions[0].id;
    const { renderer, hud } = mountGame(game, { me, spectator: true, water });
    hud.toast(`Rejeu · ${mapTitle(game)}`);
    const names = Object.fromEntries(saved.setup.players.filter((p) => p.human).map((p) => [p.faction, p.name]));
    const bar = $('#replayBar');
    bar.classList.remove('hidden');
    const actions = saved.actions;
    const ctl = { i: 0, playing: true, speed: 1 };
    const render = () => {
      bar.querySelector('[data-r=play]').textContent = ctl.playing ? 'Pause' : 'Lecture';
      bar.querySelector('[data-r=speed]').textContent = `×${ctl.speed}`;
      bar.querySelector('.r-progress').textContent = `Tour ${game.turn} · action ${ctl.i} / ${actions.length}`;
      bar.querySelector('.r-fill').style.width = `${(ctl.i / actions.length) * 100}%`;
    };
    const step = () => {
      if (ctl.i >= actions.length) return false;
      applyAction(game, actions[ctl.i++]);
      hud.refresh();
      render();
      return true;
    };
    bar.onclick = (e) => {
      const b = e.target.closest('[data-r]');
      if (!b) return;
      if (b.dataset.r === 'play') ctl.playing = !ctl.playing;
      else if (b.dataset.r === 'step') {
        ctl.playing = false;
        step();
      } else if (b.dataset.r === 'speed') ctl.speed = ctl.speed >= 8 ? 1 : ctl.speed * 2;
      else if (b.dataset.r === 'turn') {
        // Avance jusqu'au tour suivant d'un coup.
        const turn = game.turn;
        while (game.turn === turn && step());
      } else if (b.dataset.r === 'restart') location.reload();
      render();
    };
    render();
    game.on((e) => {
      if (e.type === 'gameover') {
        setTimeout(() => showEnd(game, me, {
          spectator: true, names,
          actions: `<a class="mn-btn ghost" href="${withProfile(`?rejeu=${encodeURIComponent(saved.id)}`)}">Revoir depuis le début</a><a class="mn-btn ghost" href="${withProfile('?rejeu')}">Autres rejeux</a>`,
        }), 1200);
      }
    });
    for (;;) {
      if (!ctl.playing || ctl.i >= actions.length) {
        await sleep(120);
        continue;
      }
      step();
      await sleep(300 / ctl.speed);
      while (ctl.speed <= 2 && renderer.busy()) await sleep(30);
    }
  }

  // ---------- Entrées ----------

  const api = {
    // Ouvre une vue du menu en ligne et demande ce qu'il faut au serveur.
    open(view) {
      conn.connect();
      if (view === 'online') conn.send({ type: 'rooms' });
      if (view === 'ranking') conn.send({ type: 'leaderboard' });
      if (view === 'replays') conn.send({ type: 'replays' });
      showMenu(view);
    },
  };

  if (params.has('regarder')) {
    conn.connect();
    conn.send({ type: 'room.spectate', room: params.get('regarder') });
  } else if (params.get('rejeu')) {
    conn.connect();
    conn.send({ type: 'replay', id: params.get('rejeu') });
  } else if (params.has('rejeu')) {
    api.open('replays');
  } else if (params.has('en-ligne')) {
    api.open('online');
  }
  return api;
}
