// Serveur de Marées noires : il sert le jeu (Vite en développement, le
// dossier dist/ en production) et les parties en ligne par WebSocket sur /ws.
//   npm run dev    → développement, avec rechargement à chaud
//   npm start      → construit le jeu puis le sert
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { openDb } from './db.js';
import { Lobby } from './lobby.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const dev = process.argv.includes('--dev');
const port = Number(process.env.PORT ?? 5174);
const db = openDb(process.env.DB_FILE ?? join(root, 'server', 'data', 'marees.db'));
const lobby = new Lobby(db);

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2',
};

// Production : fichiers statiques du dossier dist/.
async function serveStatic(req, res) {
  const dist = join(root, 'dist');
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = normalize(join(dist, path));
  if (!file.startsWith(dist)) {
    res.writeHead(403).end();
    return;
  }
  try {
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404).end('Introuvable');
  }
}

const server = http.createServer();
let handler = serveStatic;
if (dev) {
  const { createServer } = await import('vite');
  const vite = await createServer({ root, appType: 'mpa', server: { middlewareMode: true, hmr: { server } } });
  handler = (req, res) => vite.middlewares(req, res);
}
server.on('request', (req, res) => handler(req, res));

// Les parties en ligne passent par /ws ; Vite garde ses propres connexions.
const wss = new WebSocketServer({ noServer: true });
server.on('upgrade', (req, socket, head) => {
  if (!req.url.startsWith('/ws')) return;
  wss.handleUpgrade(req, socket, head, (ws) => lobby.connect(ws));
});

server.listen(port, () => {
  console.log(`Marées noires : http://localhost:${port}${dev ? ' (développement)' : ''}`);
});
