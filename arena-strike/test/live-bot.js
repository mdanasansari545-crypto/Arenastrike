/** Live bot for browser test: quick-joins an FFA room, patrols and shoots. Runs until killed. */
import { io } from 'socket.io-client';

const URL = process.env.TEST_URL || 'http://localhost:3001';
const NAME = process.env.BOT_NAME || 'ShadowBot';
const MODE = process.env.BOT_MODE || 'ffa';

const c = io(URL, { transports: ['websocket'] });
let selfId = null, state = null, dir = Math.random() * Math.PI * 2;

c.on('connect', () => c.emit('hello', { name: NAME }));
c.on('welcome', (d) => { selfId = d.id; console.log('bot ready', selfId); c.emit('room:quick', { mode: MODE }); });
c.on('game:state', (s) => { if (s.ph !== 'waiting') state = s; });
c.on('room:joined', (d) => console.log('joined room', d.room.id, d.room.phase));

setInterval(() => {
  if (!state || !selfId) return;
  const me = state.pl.find((p) => p.i === selfId);
  if (!me || !me.al) return;
  // wander
  dir += (Math.random() - 0.5) * 0.7;
  const mx = Math.cos(dir), my = Math.sin(dir);
  let aim = dir;
  // aim at nearest enemy if any
  let best = null, bestD = Infinity;
  for (const p of state.pl) {
    if (p.i === selfId || !p.al) continue;
    const d = Math.hypot(p.x - me.x, p.y - me.y);
    if (d < bestD) { bestD = d; best = p; }
  }
  if (best) aim = Math.atan2(best.y - me.y, best.x - me.x);
  c.emit('game:input', { mx, my, aim });
  c.emit('game:shoot', { aim });
}, 120);

process.on('SIGINT', () => { c.disconnect(); process.exit(0); });
