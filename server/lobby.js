// Le cœur du serveur : joueurs connectés, salons, file de matchmaking et
// parties en cours. Le serveur fait foi : il garde la vraie partie (le même
// moteur que le navigateur), vérifie chaque action, la diffuse à tous et fait
// jouer l'IA. Les navigateurs rejouent les actions sur leur copie.
import { randomUUID } from 'node:crypto';
import { Game } from '../src/core/game.js';
import { aiTurn } from '../src/core/ai.js';
import { applyAction } from '../src/core/actions.js';
import { MAP_TYPES } from '../src/core/map.js';
import { FACTIONS } from '../src/core/data.js';
import { updateElo } from './elo.js';

const FACTION_IDS = FACTIONS.map((f) => f.id);
const MAP_IDS = Object.keys(MAP_TYPES);
const SIZES = [16, 20, 24];
const AI_STEP_MS = 260; // pause entre deux actions de l'IA, pour que les joueurs suivent
const ROOM_LINGER_MS = 5 * 60 * 1000; // un salon terminé reste consultable cinq minutes

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Réglages d'un salon, ramenés à des valeurs sûres.
export function cleanSettings(s = {}) {
  return {
    size: SIZES.includes(s.size) ? s.size : 20,
    mapType: MAP_IDS.includes(s.mapType) ? s.mapType : 'random',
    maxPlayers: [2, 3].includes(s.maxPlayers) ? s.maxPlayers : 3,
    ai: s.ai !== false, // compléter les places vides avec l'IA
    turnSeconds: [30, 60, 90, 120, 180].includes(s.turnSeconds) ? s.turnSeconds : 90,
  };
}

export class Room {
  constructor(lobby, { name, host, settings, matched = false }) {
    this.lobby = lobby;
    this.id = randomUUID().slice(0, 8);
    this.name = String(name || 'Salon').slice(0, 32);
    this.hostId = host;
    this.settings = cleanSettings(settings);
    this.matched = matched; // créé par le matchmaking
    this.seats = []; // { faction, playerId, name }
    // Spectateurs : inscrits dans le salon avant la partie (ils ne prennent
    // pas de place de joueur), plus les joueurs éliminés qui continuent de regarder.
    this.spectators = new Map(); // playerId -> nom
    this.status = 'lobby';
    this.created = Date.now();
    this.game = null;
    this.setup = null;
    this.actions = [];
    this.deadline = 0;
    this.timer = null;
    this.aiRunning = false;
  }

  // ---------- Places ----------

  seatOf(playerId) {
    return this.seats.find((s) => s.playerId === playerId) ?? null;
  }

  join(player, faction) {
    if (this.status !== 'lobby') return 'La partie a déjà commencé.';
    if (this.seatOf(player.id)) return null;
    if (this.seats.length >= this.settings.maxPlayers) return 'Le salon est complet.';
    this.spectators.delete(player.id);
    const free = FACTION_IDS.filter((f) => !this.seats.some((s) => s.faction === f));
    const pick = free.includes(faction) ? faction : free[0];
    this.seats.push({ faction: pick, playerId: player.id, name: player.name });
    return null;
  }

  // Regarder plutôt que jouer : on laisse sa place, sans compter parmi les joueurs.
  watch(player) {
    if (this.status !== 'lobby') return 'La partie a déjà commencé : on ne devient spectateur qu’avant.';
    if (this.spectators.size >= 12) return 'Trop de spectateurs.';
    // L'hôte qui préfère regarder reste l'hôte : c'est toujours lui qui lance.
    const host = this.hostId;
    this.leave(player.id);
    if (host === player.id) this.hostId = host;
    this.spectators.set(player.id, player.name);
    return null;
  }

  get empty() {
    return !this.seats.length && !this.spectators.size;
  }

  isMember(playerId) {
    return !!this.seatOf(playerId) || this.spectators.has(playerId);
  }

  leave(playerId) {
    if (this.status !== 'lobby') return;
    this.spectators.delete(playerId);
    this.seats = this.seats.filter((s) => s.playerId !== playerId);
    if (this.hostId === playerId) this.hostId = this.seats[0]?.playerId ?? [...this.spectators.keys()][0] ?? null;
  }

  changeFaction(playerId, faction) {
    const seat = this.seatOf(playerId);
    if (!seat || this.status !== 'lobby' || !FACTION_IDS.includes(faction)) return;
    if (this.seats.some((s) => s.faction === faction)) return;
    seat.faction = faction;
  }

  // Ce que voient les clients dans la liste des salons et dans le salon.
  summary() {
    return {
      id: this.id, name: this.name, hostId: this.hostId, status: this.status, settings: this.settings,
      seats: this.seats.map((s) => ({ faction: s.faction, name: s.name, playerId: s.playerId, online: this.lobby.isOnline(s.playerId) })),
      spectators: [...this.spectators].map(([playerId, name]) => ({ playerId, name })),
      turn: this.game?.turn ?? null, matched: this.matched,
    };
  }

  // ---------- Partie ----------

  start(byPlayerId) {
    if (this.status !== 'lobby') return 'La partie a déjà commencé.';
    if (byPlayerId != null && byPlayerId !== this.hostId) return 'Seul l’hôte peut lancer la partie.';
    if (!this.seats.length) return 'Personne n’est assis.';
    const human = new Map(this.seats.map((s) => [s.faction, s]));
    // Les cultes des joueurs, puis l'IA complète les places vides.
    const count = this.settings.ai ? Math.max(this.settings.maxPlayers, this.seats.length) : this.seats.length;
    const all = [...human.keys()];
    for (const f of FACTION_IDS) if (all.length < count && !human.has(f)) all.push(f);
    all.sort((a, b) => a - b);
    if (all.length < 2) return 'Il faut au moins deux cultes (active l’IA).';
    const mapType = this.settings.mapType === 'random' ? MAP_IDS[Math.floor(Math.random() * MAP_IDS.length)] : this.settings.mapType;
    this.setup = {
      seed: Math.floor(Math.random() * 1e9),
      size: this.settings.size,
      mapType,
      online: true,
      players: all.map((f) => ({ faction: f, human: human.has(f), name: human.get(f)?.name ?? null })),
    };
    this.game = Game.fromSetup(this.setup);
    this.actions = [];
    this.status = 'playing';
    this.started = Date.now();
    for (const s of this.seats) this.lobby.sendToPlayer(s.playerId, this.startMessage(s.faction));
    for (const id of this.spectators.keys()) this.lobby.sendToPlayer(id, this.startMessage(null));
    this.lobby.broadcastRooms();
    this.nextTurn();
    return null;
  }

  // Tout ce qu'il faut à un navigateur pour reconstruire la partie.
  startMessage(faction) {
    return {
      type: 'game.start', room: this.id, setup: this.setup, you: faction,
      actions: this.actions, deadline: this.deadline, now: Date.now(),
    };
  }

  broadcast(msg) {
    for (const s of this.seats) this.lobby.sendToPlayer(s.playerId, msg);
    for (const id of this.spectators.keys()) this.lobby.sendToPlayer(id, msg);
  }

  // Une action venue d'un joueur : on vérifie que c'est son tour.
  play(playerId, action) {
    if (this.status !== 'playing' || this.aiRunning) return 'Ce n’est pas ton tour.';
    const seat = this.seatOf(playerId);
    if (!seat || this.game.current.id !== seat.faction) return 'Ce n’est pas ton tour.';
    return this.apply(action) ? null : 'Action impossible.';
  }

  apply(action) {
    const clean = JSON.parse(JSON.stringify(action ?? {}));
    if (!applyAction(this.game, clean)) return false;
    this.record(clean);
    if (this.game.result) this.finish();
    else if (clean.kind === 'end') this.nextTurn();
    return true;
  }

  record(action) {
    this.actions.push(action);
    this.broadcast({ type: 'game.action', action, index: this.actions.length - 1 });
  }

  // Au tour suivant : l'IA joue, ou l'on lance le minuteur du joueur.
  nextTurn() {
    clearTimeout(this.timer);
    if (this.status !== 'playing') return;
    const current = this.game.current;
    if (!current.human) {
      this.deadline = 0;
      this.broadcast({ type: 'game.turn', current: current.id, turn: this.game.turn, deadline: 0, now: Date.now() });
      this.runAI();
      return;
    }
    this.deadline = Date.now() + this.settings.turnSeconds * 1000;
    this.broadcast({ type: 'game.turn', current: current.id, turn: this.game.turn, deadline: this.deadline, now: Date.now() });
    const faction = current.id;
    const turn = this.game.turn;
    // Temps écoulé : le serveur termine le tour à la place du joueur.
    this.timer = setTimeout(() => {
      if (this.status === 'playing' && this.game.current.id === faction && this.game.turn === turn) this.apply({ kind: 'end' });
    }, this.settings.turnSeconds * 1000 + 200);
  }

  async runAI() {
    this.aiRunning = true;
    for (const step of aiTurn(this.game)) {
      if (this.status !== 'playing') break;
      this.record(step.action);
      if (this.game.result) break;
      await sleep(this.lobby.aiDelay);
    }
    this.aiRunning = false;
    if (this.status !== 'playing') return;
    if (this.game.result) this.finish();
    else this.apply({ kind: 'end' });
  }

  // Fin de partie : classement Elo des humains, sauvegarde du rejeu.
  finish() {
    if (this.status !== 'playing') return;
    this.status = 'ended';
    clearTimeout(this.timer);
    const g = this.game;
    const result = g.result;
    const order = [...g.factions].sort((a, b) =>
      (b.id === result.winner) - (a.id === result.winner) || g.score(b.id) - g.score(a.id));
    const rank = new Map(order.map((f, i) => [f.id, i]));
    const humans = this.seats.map((s) => ({ ...s, player: this.lobby.db.player(s.playerId) })).filter((s) => s.player);
    const ranked = humans.length >= 2;
    const elo = {};
    if (ranked) {
      const next = updateElo(humans.map((s) => ({ id: s.playerId, elo: s.player.elo, rank: rank.get(s.faction) })));
      for (const s of humans) {
        this.lobby.db.rate(s.playerId, next[s.playerId], s.faction === result.winner);
        elo[s.faction] = { name: s.name, before: s.player.elo, after: Math.round(next[s.playerId]) };
      }
    }
    const summary = {
      room: this.name, mapType: this.setup.mapType, size: this.setup.size, turns: g.turn, reason: result.reason,
      players: this.setup.players.map((p) => ({ faction: p.faction, name: p.name, human: p.human, score: g.score(p.faction) })),
      winner: result.winner,
    };
    this.lobby.db.saveGame({
      id: this.id, created: this.started, ended: Date.now(), ranked, setup: this.setup, actions: this.actions, result, summary,
    });
    this.broadcast({ type: 'game.over', result, elo, replay: this.id, summary });
    this.lobby.broadcastRooms();
    setTimeout(() => this.lobby.closeRoom(this), ROOM_LINGER_MS).unref?.();
  }

  close() {
    this.status = this.status === 'playing' ? 'ended' : this.status;
    clearTimeout(this.timer);
  }
}

export class Lobby {
  constructor(db, { aiDelay = AI_STEP_MS } = {}) {
    this.db = db;
    this.aiDelay = aiDelay;
    this.sockets = new Map(); // ws -> { playerId, room, watching }
    this.rooms = new Map();
    this.queue = new Map(); // playerId -> { elo, since }
    this.matchTimer = setInterval(() => this.matchmake(), 1000);
    this.matchTimer.unref?.();
  }

  // ---------- Connexions ----------

  send(ws, msg) {
    if (ws.readyState === 1) ws.send(JSON.stringify(msg));
  }

  sendToPlayer(playerId, msg) {
    for (const [ws, s] of this.sockets) if (s.playerId === playerId) this.send(ws, msg);
  }

  isOnline(playerId) {
    for (const s of this.sockets.values()) if (s.playerId === playerId) return true;
    return false;
  }

  connect(ws) {
    this.sockets.set(ws, { playerId: null, watching: null });
    ws.on('message', (data) => {
      let msg;
      try {
        msg = JSON.parse(String(data));
      } catch {
        return;
      }
      try {
        this.handle(ws, msg);
      } catch (err) {
        this.send(ws, { type: 'error', message: 'Erreur du serveur.' });
        console.error(err);
      }
    });
    ws.on('close', () => this.disconnect(ws));
  }

  disconnect(ws) {
    const s = this.sockets.get(ws);
    this.sockets.delete(ws);
    if (!s) return;
    if (s.playerId && !this.isOnline(s.playerId)) {
      this.queue.delete(s.playerId);
      // Hors partie, un joueur (ou spectateur) déconnecté libère sa place.
      for (const room of [...this.rooms.values()]) {
        if (room.status === 'lobby' && room.isMember(s.playerId)) room.leave(s.playerId);
        if (room.status === 'lobby' && room.empty) this.closeRoom(room);
      }
    }
    this.broadcastRooms();
  }

  // ---------- Messages ----------

  handle(ws, msg) {
    const s = this.sockets.get(ws);
    if (msg.type === 'hello') {
      const player = this.db.login(msg.token, msg.name);
      s.playerId = player.id;
      this.send(ws, { type: 'welcome', player: publicPlayer(player, true) });
      this.send(ws, { type: 'rooms', rooms: this.roomList() });
      // Retour dans une partie en cours après une coupure.
      const room = [...this.rooms.values()].find((r) => r.status === 'playing' && r.isMember(player.id));
      if (room) this.send(ws, room.startMessage(room.seatOf(player.id)?.faction ?? null));
      return;
    }
    if (!s.playerId) return this.send(ws, { type: 'error', message: 'Présente-toi d’abord.' });
    const me = this.db.player(s.playerId);
    const roomOf = () => this.rooms.get(msg.room);
    switch (msg.type) {
      case 'rename': {
        const p = this.db.rename(me.id, msg.name);
        for (const room of this.rooms.values()) {
          const seat = room.seatOf(me.id);
          if (seat && room.status === 'lobby') seat.name = p.name;
        }
        this.send(ws, { type: 'welcome', player: publicPlayer(p, true) });
        this.broadcastRooms();
        break;
      }
      case 'rooms':
        this.send(ws, { type: 'rooms', rooms: this.roomList() });
        break;
      case 'room.create': {
        this.leaveAll(me.id);
        const room = new Room(this, { name: msg.name || `Salon de ${me.name}`, host: me.id, settings: msg.settings });
        this.rooms.set(room.id, room);
        room.join(me, msg.faction);
        this.broadcastRooms();
        this.send(ws, { type: 'room', room: room.summary() });
        break;
      }
      case 'room.join': {
        const room = roomOf();
        if (!room) return this.error(ws, 'Ce salon n’existe plus.');
        if (room.seatOf(me.id)) return this.send(ws, { type: 'room', room: room.summary() });
        this.leaveAll(me.id, room);
        const err = room.join(me, msg.faction);
        if (err) return this.error(ws, err);
        this.broadcastRooms();
        this.pushRoom(room);
        break;
      }
      case 'room.leave': {
        this.leaveAll(me.id);
        this.send(ws, { type: 'room', room: null });
        break;
      }
      case 'room.faction': {
        const room = roomOf();
        room?.changeFaction(me.id, msg.faction);
        if (room) this.pushRoom(room);
        break;
      }
      case 'room.settings': {
        const room = roomOf();
        if (room && room.hostId === me.id && room.status === 'lobby') {
          room.settings = cleanSettings({ ...room.settings, ...msg.settings });
          room.seats = room.seats.slice(0, room.settings.maxPlayers);
          this.pushRoom(room);
          this.broadcastRooms();
        }
        break;
      }
      case 'room.start': {
        const room = roomOf();
        const err = room ? room.start(me.id) : 'Ce salon n’existe plus.';
        if (err) this.error(ws, err);
        break;
      }
      case 'room.watch': {
        const room = roomOf();
        if (!room) return this.error(ws, 'Ce salon n’existe plus.');
        this.leaveAll(me.id, room);
        const err = room.watch(me);
        if (err) return this.error(ws, err);
        this.broadcastRooms();
        this.pushRoom(room);
        break;
      }
      case 'game.action': {
        const room = roomOf();
        const err = room ? room.play(me.id, msg.action) : 'Partie introuvable.';
        if (err) this.send(ws, { type: 'game.rejected', message: err, action: msg.action });
        break;
      }
      case 'queue.join': {
        this.leaveAll(me.id);
        this.queue.set(me.id, { elo: me.elo, since: Date.now() });
        this.send(ws, { type: 'queue', waiting: true, players: this.queue.size });
        break;
      }
      case 'queue.leave': {
        this.queue.delete(me.id);
        this.send(ws, { type: 'queue', waiting: false });
        break;
      }
      case 'leaderboard':
        this.send(ws, { type: 'leaderboard', rows: this.db.leaderboard(50) });
        break;
      case 'replays':
        this.send(ws, { type: 'replays', rows: this.db.listGames(40) });
        break;
      case 'replay': {
        const game = this.db.getGame(String(msg.id));
        if (!game) return this.error(ws, 'Rejeu introuvable.');
        this.send(ws, { type: 'replay', game });
        break;
      }
      default:
        break;
    }
  }

  error(ws, message) {
    this.send(ws, { type: 'error', message });
  }

  // Quitte les salons en attente (et la file) avant d'en rejoindre un autre.
  leaveAll(playerId, except = null) {
    this.queue.delete(playerId);
    for (const room of [...this.rooms.values()]) {
      if (room === except || room.status !== 'lobby' || !room.isMember(playerId)) continue;
      room.leave(playerId);
      if (room.empty) this.closeRoom(room);
      else this.pushRoom(room);
    }
    this.broadcastRooms();
  }

  pushRoom(room) {
    const msg = { type: 'room', room: room.summary() };
    for (const seat of room.seats) this.sendToPlayer(seat.playerId, msg);
    for (const id of room.spectators.keys()) this.sendToPlayer(id, msg);
  }

  roomList() {
    return [...this.rooms.values()].filter((r) => r.status !== 'ended').map((r) => r.summary());
  }

  broadcastRooms() {
    const rooms = this.roomList();
    for (const ws of this.sockets.keys()) this.send(ws, { type: 'rooms', rooms });
  }

  closeRoom(room) {
    room.close();
    this.rooms.delete(room.id);
    this.broadcastRooms();
  }

  // ---------- Matchmaking ----------

  // Toutes les secondes : on réunit deux joueurs de niveau proche ; l'écart
  // toléré s'élargit avec l'attente. Un troisième culte est joué par l'IA.
  matchmake() {
    const waiting = [...this.queue.entries()].map(([id, q]) => ({ id, ...q })).sort((a, b) => a.since - b.since);
    const now = Date.now();
    const taken = new Set();
    for (const a of waiting) {
      if (taken.has(a.id)) continue;
      const span = 100 + 20 * ((now - a.since) / 1000);
      const b = waiting.find((o) => o !== a && !taken.has(o.id) && Math.abs(o.elo - a.elo) <= span);
      if (!b) continue;
      taken.add(a.id);
      taken.add(b.id);
      this.queue.delete(a.id);
      this.queue.delete(b.id);
      const pa = this.db.player(a.id);
      const pb = this.db.player(b.id);
      const room = new Room(this, { name: `${pa.name} contre ${pb.name}`, host: a.id, settings: { maxPlayers: 3, ai: true, size: 20 }, matched: true });
      this.rooms.set(room.id, room);
      room.join(pa);
      room.join(pb);
      for (const p of [pa, pb]) this.sendToPlayer(p.id, { type: 'queue', waiting: false, matched: room.id });
      room.start(null);
    }
    for (const [id] of this.queue) this.sendToPlayer(id, { type: 'queue', waiting: true, players: this.queue.size });
  }

  stop() {
    clearInterval(this.matchTimer);
    for (const room of this.rooms.values()) room.close();
  }
}

function publicPlayer(p, withToken = false) {
  return { id: p.id, name: p.name, elo: p.elo, games: p.games, wins: p.wins, ...(withToken ? { token: p.token } : {}) };
}
