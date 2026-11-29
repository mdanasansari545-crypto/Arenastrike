/**
 * ARENA STRIKE - server entry point.
 * Express serves the client from /public (and shared game code from /src/game
 * at /shared so the browser and Node run the exact same rules), Socket.IO
 * handles real-time multiplayer on the same origin/port.
 *
 * Render.com injects PORT as an environment variable; we bind 0.0.0.0.
 */
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { Server } from 'socket.io';

import { CONFIG } from './src/config/config.js';
import { RoomManager } from './src/rooms/roomManager.js';
import { setupSocketHandlers } from './src/multiplayer/connection.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  maxHttpBufferSize: 1e5, // 100 KB is plenty for our tiny JSON payloads
  pingInterval: 10000,
  pingTimeout: 20000,
});

const manager = new RoomManager(io);
setupSocketHandlers(io, manager);

// Frontend + shared game modules (same rules on client and server).
// Always revalidate client code: phones (esp. WebView APKs) otherwise keep
// serving stale cached JS/CSS after a deploy and "old bugs" reappear.
app.use((req, res, next) => {
  if (req.method === 'GET' && (req.path === '/' || /\.(html|js|css)$/.test(req.path))) {
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
  }
  next();
});
app.use(express.static(path.join(__dirname, 'public')));
app.use('/shared', express.static(path.join(__dirname, 'src', 'game')));

app.get('/healthz', (_req, res) => res.json({ ok: true, rooms: manager.rooms.size }));

const PORT = Number(process.env.PORT) || CONFIG.port;
server.listen(PORT, CONFIG.host, () => {
  console.log(`ARENA STRIKE online -> http://${CONFIG.host}:${PORT}`);
});

function shutdown() {
  console.log('Shutting down...');
  manager.shutdown();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
