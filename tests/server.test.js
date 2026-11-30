import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { Lobby } from '../server/lobby.js';
import { updateElo } from '../server/elo.js';
import { Game } from '../src/core/game.js';
import { applyAction } from '../src/core/actions.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Une fausse connexion WebSocket qui garde les messages reçus.
function fakeSocket() {
  const handlers = {};
  return {
    readyState: 1,
    msgs: [],
    send(data) {
      this.msgs.push(JSON.parse(data));
    },
    on(event, fn) {
      handlers[event] = fn;
    },
    emit(msg) {
      handlers.message(JSON.stringify(msg));
    },
    close() {
      handlers.close?.();
    },
    last(type) {
      return [...this.msgs].reverse().find((m) => m.type === type);
    },
  };
}

function setup() {
  const db = openDb(':memory:');
  const lobby = new Lobby(db, { aiDelay: 0 });
  const join = (name) => {
    const ws = fakeSocket();
    lobby.connect(ws);
    ws.emit({ type: 'hello', name });
    return ws;
  };
  return { db, lobby, join };
}

// Fait jouer des humains qui finissent leur tour aussitôt, jusqu'à la fin.
async function playOut(room, sockets) {
  for (let i = 0; i < 4000 && room.status === 'playing'; i++) {
    const current = room.game.current.id;
    const seat = room.seats.find((s) => s.faction === current);
    if (seat && !room.aiRunning) {
      const ws = sockets.find((w) => w.player.id === seat.playerId);
      ws.emit({ type: 'game.action', room: room.id, action: { kind: 'end' } });
    }
    await sleep(0);
  }
}

test('l’Elo récompense le vainqueur et pénalise le perdant', () => {
  const next = updateElo([{ id: 'a', elo: 1200, rank: 0 }, { id: 'b', elo: 1200, rank: 1 }]);
  assert.equal(Math.round(next.a), 1216);
  assert.equal(Math.round(next.b), 1184);
  // Battre plus fort que soi rapporte davantage.
  const upset = updateElo([{ id: 'a', elo: 1000, rank: 0 }, { id: 'b', elo: 1400, rank: 1 }]);
  assert.ok(upset.a - 1000 > 16);
});

test('salon : créer, rejoindre, lancer, jouer, classer et sauvegarder le rejeu', async () => {
  const { db, lobby, join } = setup();
  const a = join('Alice');
  const b = join('Bob');
  a.player = a.last('welcome').player;
  b.player = b.last('welcome').player;
  a.emit({ type: 'room.create', name: 'Test', settings: { size: 16, maxPlayers: 3, turnSeconds: 30, mapType: 'archipel' } });
  const roomId = a.last('room').room.id;
  b.emit({ type: 'room.join', room: roomId });
  assert.equal(a.last('room').room.seats.length, 2);
  // Un spectateur s'inscrit avant la partie : il ne prend pas de place de joueur.
  const watcher = join('Carole');
  watcher.emit({ type: 'room.watch', room: roomId });
  const summary = a.last('room').room;
  assert.equal(summary.seats.length, 2);
  assert.equal(summary.spectators.length, 1);
  // Seul l'hôte lance.
  b.emit({ type: 'room.start', room: roomId });
  assert.match(b.last('error').message, /hôte/);
  a.emit({ type: 'room.start', room: roomId });
  const start = a.last('game.start');
  assert.ok(start && start.setup.players.length === 3, 'deux joueurs et une IA');
  assert.equal(watcher.last('game.start').you, null, 'le spectateur reçoit la partie sans culte');
  // Une fois la partie commencée, on ne devient plus spectateur.
  const late = join('Denis');
  late.emit({ type: 'room.watch', room: roomId });
  assert.match(late.last('error').message, /avant/);
  // Une action hors tour est refusée.
  const room = lobby.rooms.get(roomId);
  const notCurrent = room.game.current.id === start.you ? b : a;
  notCurrent.emit({ type: 'game.action', room: roomId, action: { kind: 'end' } });
  assert.ok(notCurrent.last('game.rejected'));
  await playOut(room, [a, b]);
  assert.equal(room.status, 'ended');
  const over = a.last('game.over');
  assert.ok(over.result);
  // Classement : deux humains, la partie est classée.
  const elo = Object.values(over.elo);
  assert.equal(elo.length, 2);
  assert.ok(db.leaderboard().length === 2);
  // Le rejeu est sauvegardé et reproduit exactement la partie.
  const saved = db.getGame(roomId);
  const replay = Game.fromSetup(saved.setup);
  for (const act of saved.actions) assert.ok(applyAction(replay, act));
  assert.deepEqual(replay.result, room.game.result);
  // Le spectateur a reçu toutes les actions.
  assert.equal(watcher.msgs.filter((m) => m.type === 'game.action').length, saved.actions.length);
  assert.ok(watcher.last('game.over'));
  lobby.stop();
});

test('matchmaking : deux joueurs en file sont réunis dans une partie', () => {
  const { lobby, join } = setup();
  const a = join('Alice');
  const b = join('Bob');
  a.emit({ type: 'queue.join' });
  b.emit({ type: 'queue.join' });
  lobby.matchmake();
  assert.ok(a.last('game.start'));
  assert.ok(b.last('game.start'));
  assert.equal(a.last('game.start').room, b.last('game.start').room);
  lobby.stop();
});

test('un joueur qui se reconnecte retrouve sa partie', () => {
  const { lobby, join } = setup();
  const a = join('Alice');
  const token = a.last('welcome').player.token;
  a.emit({ type: 'room.create', settings: { size: 16 } });
  const roomId = a.last('room').room.id;
  a.emit({ type: 'room.start', room: roomId });
  a.close();
  const again = fakeSocket();
  lobby.connect(again);
  again.emit({ type: 'hello', token });
  assert.equal(again.last('welcome').player.name, 'Alice');
  assert.equal(again.last('game.start').room, roomId);
  lobby.stop();
});

test('trois joueurs au plus, et les spectateurs en plus', () => {
  const { lobby, join } = setup();
  const [a, b, c, d, e] = ['A1', 'B2', 'C3', 'D4', 'E5'].map(join);
  a.emit({ type: 'room.create', settings: { maxPlayers: 3 } });
  const roomId = a.last('room').room.id;
  b.emit({ type: 'room.join', room: roomId });
  c.emit({ type: 'room.join', room: roomId });
  d.emit({ type: 'room.join', room: roomId });
  assert.match(d.last('error').message, /complet/);
  d.emit({ type: 'room.watch', room: roomId });
  e.emit({ type: 'room.watch', room: roomId });
  const room = a.last('room').room;
  assert.equal(room.seats.length, 3);
  assert.equal(room.spectators.length, 2);
  // Un joueur qui passe spectateur libère sa place.
  c.emit({ type: 'room.watch', room: roomId });
  assert.equal(a.last('room').room.seats.length, 2);
  d.emit({ type: 'room.join', room: roomId });
  assert.equal(a.last('room').room.seats.length, 3);
  assert.equal(a.last('room').room.spectators.length, 2);
  lobby.stop();
});
