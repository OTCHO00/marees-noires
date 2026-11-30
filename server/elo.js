// Classement Elo à plusieurs joueurs : chaque paire de joueurs humains compte
// comme un duel. Le vainqueur bat tout le monde ; les autres se départagent
// au score de fin de partie.
export const K = 32;

export function expected(ra, rb) {
  return 1 / (1 + 10 ** ((rb - ra) / 400));
}

// `players` : [{ id, elo, rank }] — rang 0 = premier (égalité possible).
// Renvoie { id: nouvelElo }.
export function updateElo(players) {
  const out = {};
  const n = players.length;
  for (const p of players) {
    let delta = 0;
    for (const o of players) {
      if (o === p) continue;
      const s = p.rank < o.rank ? 1 : p.rank > o.rank ? 0 : 0.5;
      delta += s - expected(p.elo, o.elo);
    }
    out[p.id] = p.elo + (K / Math.max(1, n - 1)) * delta;
  }
  return out;
}
