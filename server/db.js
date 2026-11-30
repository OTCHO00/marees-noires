// Base de données du serveur (SQLite intégré à Node) : joueurs, classement
// Elo et parties terminées (de quoi les rejouer).
import { DatabaseSync } from 'node:sqlite';
import { randomUUID, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export const START_ELO = 1200;

export function openDb(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS players (
      id TEXT PRIMARY KEY,
      token TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      elo INTEGER NOT NULL DEFAULT ${START_ELO},
      games INTEGER NOT NULL DEFAULT 0,
      wins INTEGER NOT NULL DEFAULT 0,
      created INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS games (
      id TEXT PRIMARY KEY,
      created INTEGER NOT NULL,
      ended INTEGER NOT NULL,
      ranked INTEGER NOT NULL,
      setup TEXT NOT NULL,
      actions TEXT NOT NULL,
      result TEXT NOT NULL,
      summary TEXT NOT NULL
    );
  `);
  const q = {
    byToken: db.prepare('SELECT * FROM players WHERE token = ?'),
    byId: db.prepare('SELECT * FROM players WHERE id = ?'),
    insert: db.prepare('INSERT INTO players (id, token, name, created) VALUES (?, ?, ?, ?)'),
    rename: db.prepare('UPDATE players SET name = ? WHERE id = ?'),
    rate: db.prepare('UPDATE players SET elo = ?, games = games + 1, wins = wins + ? WHERE id = ?'),
    top: db.prepare('SELECT id, name, elo, games, wins FROM players WHERE games > 0 ORDER BY elo DESC, wins DESC LIMIT ?'),
    saveGame: db.prepare('INSERT INTO games (id, created, ended, ranked, setup, actions, result, summary) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'),
    listGames: db.prepare('SELECT id, created, ended, ranked, summary FROM games ORDER BY ended DESC LIMIT ?'),
    getGame: db.prepare('SELECT * FROM games WHERE id = ?'),
  };
  return {
    // Retrouve un joueur par son jeton, ou en crée un nouveau.
    login(token, name) {
      const found = token && q.byToken.get(token);
      if (found) return found;
      const id = randomUUID();
      const fresh = randomBytes(18).toString('base64url');
      q.insert.run(id, fresh, cleanName(name) || `Veilleur-${id.slice(0, 4)}`, Date.now());
      return q.byId.get(id);
    },
    rename(id, name) {
      const clean = cleanName(name);
      if (clean) q.rename.run(clean, id);
      return q.byId.get(id);
    },
    player: (id) => q.byId.get(id),
    rate: (id, elo, won) => q.rate.run(Math.round(elo), won ? 1 : 0, id),
    leaderboard: (limit = 50) => q.top.all(limit),
    saveGame(game) {
      q.saveGame.run(game.id, game.created, game.ended, game.ranked ? 1 : 0, JSON.stringify(game.setup),
        JSON.stringify(game.actions), JSON.stringify(game.result), JSON.stringify(game.summary));
    },
    listGames: (limit = 30) => q.listGames.all(limit).map((r) => ({ ...r, ranked: !!r.ranked, summary: JSON.parse(r.summary) })),
    getGame(id) {
      const r = q.getGame.get(id);
      return r && {
        id: r.id, created: r.created, ended: r.ended, ranked: !!r.ranked,
        setup: JSON.parse(r.setup), actions: JSON.parse(r.actions), result: JSON.parse(r.result), summary: JSON.parse(r.summary),
      };
    },
  };
}

// Pseudo : lettres, chiffres, espaces et tirets, 2 à 20 caractères.
export function cleanName(name) {
  const s = String(name ?? '').replace(/[^\p{L}\p{N} _'’-]/gu, '').trim().slice(0, 20);
  return s.length >= 2 ? s : '';
}
