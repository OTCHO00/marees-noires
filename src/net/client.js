// Connexion au serveur de jeu (WebSocket sur /ws). Elle se présente avec le
// jeton du joueur (gardé dans le navigateur), se reconnecte toute seule et
// distribue les messages reçus à ceux qui les écoutent.
// `?profil=2` donne une autre identité dans le même navigateur (pratique pour
// jouer contre soi-même dans deux onglets).
export const PROFILE = new URLSearchParams(location.search).get('profil');
const TOKEN_KEY = `marees.token${PROFILE ? `.${PROFILE}` : ''}`;
const NAME_KEY = `marees.name${PROFILE ? `.${PROFILE}` : ''}`;

// Garde le profil dans les liens internes (?en-ligne, ?rejeu=…, ?regarder=…).
export function withProfile(href) {
  return PROFILE ? `${href}${href.includes('?') ? '&' : '?'}profil=${encodeURIComponent(PROFILE)}` : href;
}

const store = {
  get(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Sans stockage (navigation privée), le joueur reçoit un nouveau jeton à chaque visite.
    }
  },
};

export class Connection {
  constructor() {
    this.ws = null;
    this.handlers = new Map();
    this.pending = [];
    this.player = null;
    this.status = 'idle';
    this.retry = 0;
  }

  on(type, fn) {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type).add(fn);
    return () => this.handlers.get(type).delete(fn);
  }

  emit(type, msg) {
    for (const fn of this.handlers.get(type) ?? []) fn(msg);
  }

  setStatus(status) {
    this.status = status;
    this.emit('status', status);
  }

  connect() {
    if (this.ws) return;
    const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
    const ws = new WebSocket(url);
    this.ws = ws;
    this.setStatus('connecting');
    ws.onopen = () => {
      this.retry = 0;
      ws.send(JSON.stringify({ type: 'hello', token: store.get(TOKEN_KEY), name: store.get(NAME_KEY) }));
    };
    ws.onmessage = (e) => {
      let msg;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      if (msg.type === 'welcome') {
        this.player = msg.player;
        store.set(TOKEN_KEY, msg.player.token);
        store.set(NAME_KEY, msg.player.name);
        this.setStatus('online');
        // Ce qui attendait la connexion part maintenant.
        for (const m of this.pending.splice(0)) ws.send(JSON.stringify(m));
      }
      this.emit(msg.type, msg);
    };
    ws.onclose = () => {
      this.ws = null;
      this.player = null;
      this.setStatus('offline');
      // Nouvel essai, de plus en plus espacé (jusqu'à 8 s).
      const delay = Math.min(8000, 800 * 2 ** this.retry++);
      setTimeout(() => this.connect(), delay);
    };
  }

  send(msg) {
    if (this.ws?.readyState === 1 && this.player) this.ws.send(JSON.stringify(msg));
    else this.pending.push(msg);
  }

  rename(name) {
    store.set(NAME_KEY, name);
    this.send({ type: 'rename', name });
  }
}
